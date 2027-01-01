import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { loadSource } from "./load-source.mjs";

const { renderAppShell } = await loadSource("app-shell");
const { DatasetColumnControls } = await loadSource("dataset-column-controls");
const { installSelectMenus } = await loadSource("ui/select-menu");
const { addFolder } = await loadSource("datasets");

const register = (name, list) =>
  addFolder({
    name,
    list,
    read: async () => null,
    write: async () => "saved",
  });
const headers = (names) => async () => [
  { path: "a.csv", file: new File([names.join(",") + "\n"], "a.csv") },
];

async function dom(run) {
  const window = new Window({ url: "http://localhost/" });
  const names = [
    "window",
    "document",
    "HTMLElement",
    "Element",
    "Node",
    "MutationObserver",
    "Event",
    "HTMLSelectElement",
    "ResizeObserver",
    "localStorage",
  ];
  const previous = new Map(names.map((name) => [name, globalThis[name]]));
  for (const name of names)
    globalThis[name] = name === "window" ? window : window[name];
  window.HTMLElement.prototype.showPopover = function () {
    this.setAttribute("data-open", "");
  };
  window.HTMLElement.prototype.hidePopover = function () {
    this.removeAttribute("data-open");
  };
  const root = window.document.createElement("div");
  window.document.body.append(root);
  renderAppShell(root);
  const ids = {
    datasetFileType: "dataset-file-type",
    datasetTimeColumn: "dataset-time-column",
    datasetColumnStatus: "dataset-column-status",
    refreshDatasetColumns: "refresh-dataset-columns",
    datasetDialog: "dataset-dialog",
  };
  const controls = Object.fromEntries(
    Object.entries(ids).map(([name, id]) => [
      name,
      window.document.getElementById(id),
    ]),
  );
  try {
    await run(controls, root, window);
  } finally {
    await window.happyDOM.close();
    for (const [name, value] of previous) globalThis[name] = value;
  }
}

test("dataset selectors list every header, support search inside a modal and reject absent saved roles", () =>
  dom(async (controls, root, window) => {
    const names = [
      "asset_code",
      "recorded_at",
      ...Array.from({ length: 200 }, (_, i) => `column_${i}`),
    ];
    const id = await register("headers", headers(names));
    const columns = new DatasetColumnControls(controls);
    columns.reset(id, { timeColumn: "recorded_at" });
    await columns.load();
    installSelectMenus(root);
    assert.equal(controls.datasetTimeColumn.options.length, 203);
    assert.deepEqual(columns.validate(), { timeColumn: "recorded_at" });
    const trigger =
      controls.datasetTimeColumn.parentElement.querySelector(
        '[role="combobox"]',
      );
    trigger.click();
    const popup = root.querySelector(".ui-select-popover[data-open]");
    assert.equal(
      popup.closest("dialog"),
      controls.datasetDialog,
      "a popup outside the modal would be inert",
    );
    const search = popup.querySelector("input");
    search.value = "recorded";
    search.dispatchEvent(new window.Event("input"));
    assert.deepEqual(
      [...popup.querySelectorAll('[role="option"]')]
        .filter((option) => !option.hidden)
        .map((option) => option.textContent.trim()),
      ["recorded_at"],
    );
    controls.datasetFileType.value = "parquet";
    assert.throws(() => columns.validate(), /unavailable/);
  }));

test("an old folder header response cannot replace a newer folder's columns", () =>
  dom(async (controls) => {
    let releaseOld;
    const old = await register(
      "old",
      () =>
        new Promise((resolve) => {
          releaseOld = async () => resolve(await headers(["old_time"])());
        }),
    );
    const fresh = await register("new", headers(["new_time"]));
    const columns = new DatasetColumnControls(controls);
    columns.reset(old, {});
    const pending = columns.load();
    while (!releaseOld) await new Promise((resolve) => setTimeout(resolve, 0));
    columns.reset(fresh, {});
    await columns.load();
    await releaseOld();
    await pending;
    assert.deepEqual(
      [...controls.datasetTimeColumn.options].map((option) => option.value),
      ["", "new_time"],
    );
    assert.equal(controls.datasetTimeColumn.disabled, false);
  }));
