import { test, expect } from "@playwright/test";
test("the calibration marker moves on the rendered canvas", async ({
  page,
}) => {
  await page.goto("./");
  const canvas = page.locator("canvas");
  await expect(canvas).toBeInViewport({ ratio: 1 });
  const position = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d");
      if (!context) return -1;
      const row = context.getImageData(
        0,
        element.height / 2 + 1,
        element.width,
        1,
      ).data;
      return row.findIndex(
        (value, index) =>
          index % 4 === 0 &&
          value === 0x72 &&
          row[index + 1] === 0xeb &&
          row[index + 2] === 0xd9 &&
          row[index + 3] === 255,
      );
    });
  await expect.poll(position).toBeGreaterThanOrEqual(0);
  const first = await position();
  await expect
    .poll(async () => {
      const next = await position();
      return next >= 0 && next !== first;
    })
    .toBe(true);
});
