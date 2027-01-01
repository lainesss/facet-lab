import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./load-source.mjs";

const { parseConfig, emptyConfig } = await loadSource("config");
const { PresetStore } = await loadSource("presets");
const { folderFromDrop, guardedWriter, listedFolder } =
  await loadSource("folder");
const { PresetManager } = await loadSource("preset-manager");
const { neededColumns, entitiesFromFiles } = await loadSource("data");
const { readColumns } = await loadSource("tabular-data");

const layout = (column) => ({
  panels: [{ id: "p1", title: "T", height: 1, series: [{ id: "s1", column }] }],
  categoryMarkers: [
    { column: "state", label: "state", color: "#000000", enabled: true },
    { column: "off", label: "off", color: "#000000", enabled: false },
  ],
});

test("settings from someone else's folder keep only known, safe values", () => {
  const hostile = layout("x");
  hostile.panels[0].height = 1e9;
  hostile.panels[0].series[0].color = '" onmouseover="x';
  hostile.panels.push({ id: '"><img>', series: [] });
  const config = parseConfig(
    JSON.stringify({
      presets: [
        { id: "p", name: "Shared", layout: hostile, entities: { a: hostile } },
        { id: '"><img>', name: "Bad", layout: hostile },
      ],
      extra: true,
    }),
  );
  const [preset, ...others] = config.presets;
  assert.deepEqual(others, []);
  for (const parsed of [preset.layout, preset.entities.a]) {
    assert.equal(parsed.panels.length, 1);
    assert.equal(parsed.panels[0].height, 4);
    assert.equal(parsed.panels[0].series[0].color, "#2563eb");
  }
  assert.equal("extra" in config, false);
  assert.throws(() => parseConfig('{"panels":[]}'), /unknown format/);
});

const column = (drawn) => drawn.panels[0].series[0].column;

test("a preset draws every entity alike, except those with their own variant", async () => {
  const config = emptyConfig();
  let writes = 0;
  const store = new PresetStore(config, async () => {
    writes++;
    return "saved";
  });
  const { preset, saved } = store.create(" Pressure ", layout("x"));
  await saved;
  assert.equal(preset.name, "Pressure");
  assert.throws(() => store.create("pressure", layout("x")), /exists/);
  await store.saveForEntity(preset.id, "a", layout("y"));
  assert.equal(column(store.layout(preset.id, "a")), "y");
  assert.equal(column(store.layout(preset.id, "b")), "x");
  await store.saveForAll(preset.id, layout("z"), "a");
  assert.equal(store.hasOwnLayout(preset.id, "a"), false);
  assert.equal(column(store.layout(preset.id, "a")), "z");
  await store.saveForEntity(preset.id, "a", layout("y"));
  await store.resetEntity(preset.id, "a");
  assert.equal(column(store.layout(preset.id, "a")), "z");
  await store.remove(preset.id);
  assert.deepEqual(config.presets, []);
  assert.equal(writes, 6);
});

test("a change the folder did not receive is taken back", async () => {
  const config = emptyConfig();
  let fail = false;
  const store = new PresetStore(config, async () => {
    if (fail) throw new Error("disk full");
    return "saved";
  });
  const { preset, saved } = store.create("One", layout("x"));
  await saved;
  fail = true;
  await assert.rejects(
    store.saveForAll(preset.id, layout("y"), "a"),
    /disk full/,
  );
  assert.equal(column(store.layout(preset.id)), "x");
  await assert.rejects(store.remove(preset.id), /disk full/);
  assert.equal(store.list().length, 1);
});

test("a failed save stays unsaved on screen", async () => {
  const config = emptyConfig();
  let fail = false;
  const store = new PresetStore(config, async () => {
    if (fail) throw new Error("disk full");
    return "saved";
  });
  const { preset, saved } = store.create("One", layout("x"));
  await saved;
  const control = () => ({
    listeners: {},
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    },
  });
  const controls = Object.fromEntries(
    [
      "saveAll",
      "saveEntity",
      "resetEntity",
      "unsaved",
      "presetSelect",
      "newPreset",
      "deletePreset",
      "presetDialog",
      "presetForm",
      "presetName",
      "cancelPreset",
    ].map((name) => [name, control()]),
  );
  const statuses = [];
  let screen = store.layout(preset.id);
  const manager = new PresetManager(controls, {
    store: () => store,
    data: () => ({}),
    layout: () => screen,
    presetId: () => preset.id,
    entityId: () => "a",
    select() {},
    changed: () => manager.render(),
    status: (message, kind) => statuses.push([message, kind]),
  });
  manager.markClean(screen);
  screen = { ...screen, categoryMarkers: [] };
  manager.render();
  assert.equal(controls.unsaved.hidden, false);
  fail = true;
  controls.saveAll.listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(statuses, [["disk full", "error"]]);
  assert.equal(controls.unsaved.hidden, false);
  assert.equal(controls.saveAll.disabled, false, "it can be tried again");
  fail = false;
  controls.saveAll.listeners.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(controls.unsaved.hidden, true);
});

test("writes keep their order and leave a replaced file alone", async () => {
  let file = "old";
  const written = [];
  const folder = {
    read: async () => file,
    write: async (name, text) => {
      // The first write takes longer than the one that follows it.
      await new Promise((resolve) =>
        setTimeout(resolve, text === "1" ? 20 : 0),
      );
      written.push(text);
      file = text;
      return "saved";
    },
  };
  const write = guardedWriter(folder, "facet-lab.json", "old");
  await Promise.all([write("1"), write("2")]);
  assert.deepEqual(written, ["1", "2"]);
  file = "somebody else's";
  await assert.rejects(write("3"), /was changed in the folder/);
  assert.equal(file, "somebody else's");
});

test("only the time axis and drawn columns are loaded", async () => {
  assert.deepEqual(neededColumns(layout("x")), ["x", "state"]);
  const table = await readColumns(
    new File(["ts,x,y\n2025-01-01,1,2"], "a.csv"),
    ["ts", "x"],
  );
  assert.deepEqual([...table.values.keys()], ["ts", "x"]);
  assert.deepEqual(
    table.columns.map((column) => column.name),
    ["ts", "x", "y"],
  );
});

test("a dropped folder is opened by handle and a dropped file is ignored", async () => {
  const transfer = (handle, entry) => ({
    items: [
      {
        kind: "file",
        webkitGetAsEntry: () => entry,
        getAsFileSystemHandle: async () => handle,
      },
    ],
  });
  const folder = await folderFromDrop(
    transfer({ kind: "directory", name: "wells" }, null),
  );
  assert.equal(folder.name, "wells");
  assert.equal(
    await folderFromDrop(transfer({ kind: "file" }, { isDirectory: false })),
    null,
  );
});

test("nested files become entities named by their path", async () => {
  const folder = listedFolder("data", [
    { path: "site/well-2.parquet", file: new File([""], "well-2.parquet") },
    { path: "well-1.csv", file: new File([""], "well-1.csv") },
    { path: "facet-lab.json", file: new File(["{}"], "facet-lab.json") },
  ]);
  assert.equal(await folder.read("facet-lab.json"), "{}");
  assert.deepEqual(
    entitiesFromFiles(await folder.list()).map((entity) => entity.id),
    ["site/well-2", "well-1"],
  );
});

test("a panel height changes the chart even when there is only one", async () => {
  const { chartHeight } = await loadSource("data");
  const panels = (...heights) => heights.map((height) => ({ height }));
  assert.equal(chartHeight(panels(1)), 640);
  assert.equal(chartHeight(panels(0.5)), 370);
  assert.equal(chartHeight(panels(1.5)), 910);
  assert.equal(chartHeight(panels(1, 1)), 640);
  assert.equal(chartHeight(panels(1, 0.5)), 505);
  assert.equal(chartHeight(panels(1, 1, 1)), 850);
  assert.equal(chartHeight([]), 640);
});
