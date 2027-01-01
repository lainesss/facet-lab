import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const fixtures = ["empty", "gzip"].map((name) => ({
  name: `${name}.parquet`,
  data: readFileSync(resolve("tests/fixtures", `${name}.parquet`)).toString(
    "base64",
  ),
}));

test("opens a folder, plots an entity, saves a preset and restores it", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  // The folder dialog cannot be automated, so it returns a browser-private folder.
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle("sample", {
          create: true,
        }),
    });
  });
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await page.evaluate(async (files) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("sample", { create: true });
    for (const { name, data } of files) {
      const handle = await folder.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(
        Uint8Array.from(atob(data), (char) => char.charCodeAt(0)),
      );
      await writable.close();
    }
  }, fixtures);

  const dataset = page.getByRole("combobox", { name: "Dataset", exact: true });
  await dataset.click();
  await page.getByRole("button", { name: "Add", exact: true }).click();

  // A new folder is listed only once its settings are saved.
  const settings = page.locator("#dataset-dialog");
  await settings.getByLabel("Title").fill("Sample");
  await settings.getByRole("combobox", { name: "Time column" }).click();
  await page.getByRole("option", { name: "ts" }).click();
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(settings).toBeHidden();

  const entity = (name: string) =>
    page.locator("#entity-list").getByRole("button", { name, exact: true });
  await entity("gzip").click();
  await expect(page.locator("#status")).toHaveText("Loaded gzip");
  await expect(page.locator("#data-summary")).toContainText("3 rows");

  await page.locator("#new-preset").click();
  await page.locator("#preset-name").fill("Default");
  await page
    .locator("#preset-form")
    .getByRole("button", { name: "Save" })
    .click();
  await page.getByRole("button", { name: "Add subplot" }).click();
  await page.getByRole("button", { name: "Add chart" }).click();
  await expect(page.locator("#chart canvas")).toBeVisible();
  await expect(page.locator("#preset-unsaved")).toBeVisible();
  await page.getByRole("button", { name: "Save for all" }).click();
  await expect(page.locator("#preset-unsaved")).toBeHidden();

  await page.reload();
  await expect(page.locator("#status")).toHaveText("Loaded gzip");
  await expect(page.locator(".panel-card")).toHaveCount(1);
  await entity("empty").click();
  await expect(page.locator("#status")).toContainText("empty");
  // The site carries the license texts of what it bundles.
  const text = async (file: string) =>
    (await page.request.get(new URL(file, page.url()).href)).text();
  expect(await text("third-party-licenses.txt")).toContain("Apache License");
  expect(await text("third-party-notices.txt")).toContain("SIL OPEN FONT");
  expect(await text("third-party-notices.txt")).toContain("Cole Bemis");
  expect(errors).toEqual([]);
});
