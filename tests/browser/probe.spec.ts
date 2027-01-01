import { expect, test } from "@playwright/test";

test("probe is restricted to the fixture server", async ({ page }) => {
  await page.goto("/?seed=42&fixture=dangerous");
  await expect(page.locator("canvas")).toBeVisible();
  expect(await page.locator("canvas").getAttribute("data-player-x")).toBeNull();
  expect(await page.locator("canvas").getAttribute("data-score")).toBeNull();
  expect(await page.locator("canvas").getAttribute("data-screen")).toBeNull();
  expect(
    await page.locator("canvas").getAttribute("data-death-reason"),
  ).toBeNull();
  expect(await page.locator("canvas").getAttribute("data-mode")).toBeNull();

  await page.goto("http://127.0.0.1:4174/?seed=42");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-screen", "title");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(canvas).toHaveAttribute("data-screen", "playing");
  await expect(canvas).toHaveAttribute("data-mode", "climb");
  await expect(canvas).toHaveAttribute("data-score", "0");
  await expect(canvas).toHaveAttribute("data-player-x", /\d+/);
  const startY = Number(await canvas.getAttribute("data-player-y"));

  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-player-y")))
    .toBeLessThan(startY);
  await page.keyboard.up("KeyW");

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Title" }).click();
  await page.getByRole("button", { name: "Boss Rush" }).click();
  await expect(canvas).toHaveAttribute("data-mode", "bossRush");
  await expect(canvas).toHaveAttribute("data-camera-top", "0");
});

test("browser-test fixtures verify bouncy, dangerous, and stomp outcomes", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174/?fixture=bouncy");
  const canvas = page.locator("canvas");
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-bounces")))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyW");

  await page.goto("http://127.0.0.1:4174/?fixture=dangerous");
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.down("KeyW");
  await expect(canvas).toHaveAttribute("data-death-reason", "spike");
  await expect(page.locator("#screen-gameover")).toBeVisible();
  await page.keyboard.up("KeyW");

  await page.goto("http://127.0.0.1:4174/?fixture=extraLife");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("#hud-lives-value")).toHaveText("0");
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-rescues")))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyW");
  await expect(page.locator("#screen-playing")).toBeVisible();
  await expect(page.locator("#hud-lives-value")).toHaveText("0");

  await page.goto("http://127.0.0.1:4174/?fixture=boss");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(canvas).toHaveAttribute("data-boss-clears", "0");
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-player-y")))
    .toBeLessThan(460);
  await page.keyboard.down("KeyD");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-stomps")))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyD");
  await page.keyboard.up("KeyW");

  await page.goto("http://127.0.0.1:4174/?fixture=stomp");
  await page.getByRole("button", { name: "Play" }).click();
  await page.keyboard.down("KeyW");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-player-y")))
    .toBeLessThan(430);
  await page.keyboard.down("KeyD");
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-stomps")))
    .toBeGreaterThanOrEqual(1);
  await page.keyboard.up("KeyD");
  await page.keyboard.up("KeyW");
});

test("keyboard aliases, blur, fresh presses and teardown", async ({ page }) => {
  await page.goto("http://127.0.0.1:4174/");
  const events = await page.evaluate(async () => {
    const url = "/src/input/KeyboardAdapter.ts";
    const { keyboard } = (await import(
      url
    )) as typeof import("../../src/input/KeyboardAdapter");
    const events: string[] = [];
    const stop = keyboard(
      new Map([
        ["Space", "fire"],
        ["KeyF", "fire"],
      ]),
    ).connect(
      (a, d) => events.push(a + String(d)),
      () => events.push("blur"),
    );
    const press = (code: string, repeat = false) =>
      window.dispatchEvent(new KeyboardEvent("keydown", { code, repeat }));
    press("Space");
    press("KeyF");
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    window.dispatchEvent(new Event("blur"));
    press("Space", true);
    press("Space");
    stop();
    press("Space");
    return events;
  });
  expect(events).toEqual([
    "firetrue",
    "firefalse",
    "blur",
    "firetrue",
    "firefalse",
  ]);
});

test("screen transitions clear actions once and focus the active panel", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4174/");
  const result = await page.evaluate(async () => {
    const url = "/src/ui/ScreenManager.ts";
    const { screenManager } = (await import(
      url
    )) as typeof import("../../src/ui/ScreenManager");
    const panels = [
      document.createElement("section"),
      document.createElement("section"),
    ] as const;
    document.body.append(...panels);
    let cleared = 0;
    const show = screenManager(
      new Map([
        [1, panels[0]],
        [2, panels[1]],
      ]),
      () => cleared++,
    );
    show(1);
    show(1);
    show(2);
    return [
      cleared,
      panels[0].hidden,
      panels[1].hidden,
      document.activeElement === panels[1],
    ];
  });
  expect(result).toEqual([2, true, false, true]);
});
