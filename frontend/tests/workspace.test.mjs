import test from "node:test";
import assert from "node:assert/strict";
import * as echarts from "echarts";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { loadSource } from "./load-source.mjs";

const { loadWorkspace, saveWorkspace } = await loadSource("workspace-state");
const { loadEntity, newPanel, newSeries } = await loadSource("data");
const { ExplorerChart } = await loadSource("chart");
const { emptyConfig } = await loadSource("config");
const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
};
const layout = () => ({
  panels: [
    {
      ...newPanel(),
      title: "Unsaved pressure chart",
      series: [newSeries("pressure")],
    },
  ],
  categoryMarkers: [],
});

test("reload restores the current page, dataset, entity, named preset and unsaved layout", () => {
  const savedStorage = storage();
  const session = {
    datasetId: "dataset-7",
    entityId: "well-42",
    layout: layout(),
    namedPresetId: "preset-3",
  };
  saveWorkspace(session, savedStorage);
  const restored = loadWorkspace(savedStorage);
  assert.deepEqual(restored, session);
  assert.notEqual(restored.layout, session.layout);
  restored.layout.panels[0].title = "Changed after reload";
  assert.equal(
    loadWorkspace(savedStorage).layout.panels[0].title,
    "Unsaved pressure chart",
  );
});

test("unavailable storage and invalid session do not prevent opening the app", () => {
  assert.equal(loadWorkspace({ getItem: () => '{"view":"unknown"}' }), null);
  assert.equal(
    loadWorkspace({
      getItem: () => {
        throw new Error("Storage blocked");
      },
    }),
    null,
  );
  assert.doesNotThrow(() =>
    saveWorkspace(
      {},
      {
        setItem: () => {
          throw new Error("Quota reached");
        },
      },
    ),
  );
});

test("only the known settings of a session are restored", () => {
  const savedStorage = storage();
  const session = {
    datasetId: "dataset-7",
    entityId: "well-42",
    layout: layout(),
    namedPresetId: null,
  };
  saveWorkspace({ ...session, unknown: true }, savedStorage);
  assert.deepEqual(loadWorkspace(savedStorage), session);
});

test("reloading file values updates plots without losing panels, zoom or legend visibility", async () => {
  const entity = {
    id: "well-42",
    file: new File(
      ["ts,pressure\n2025-01-03,\n2025-01-01,4\n2025-01-02,9"],
      "well-42.csv",
    ),
  };
  const preset = layout();
  const raw = await loadEntity(entity, { timeColumn: "ts" }, ["pressure"]);
  const updated = await loadEntity(
    {
      id: entity.id,
      file: new File(
        ["ts,pressure\n2025-01-01,4\n2025-01-02,10\n2025-01-03,"],
        "well-42.csv",
      ),
    },
    { timeColumn: "ts" },
    ["pressure"],
  );
  updated.entity = entity; // Compare redraws of the same logical file.
  const chart = Object.create(ExplorerChart.prototype);
  chart.boxZoom = { cancel() {} };
  chart.boxedAxes = new Set();
  chart.chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    width: 900,
    height: 640,
  });
  try {
    assert.doesNotThrow(() => chart.render(raw, preset));
    assert.deepEqual(
      chart.chart.getOption().series[0].data.map((point) => point[1]),
      [4, 9, null],
    );
    chart.chart.dispatchAction({
      type: "dataZoom",
      dataZoomIndex: 0,
      start: 20,
      end: 80,
    });
    chart.chart.setOption({
      yAxis: [{ id: chart.chart.getOption().yAxis[0].id, min: 3, max: 12 }],
      legend: { selected: { pressure: false } },
    });
    // Only a range drawn with a box outlives new values; others are refitted.
    chart.boxedAxes.add(String(chart.chart.getOption().yAxis[0].id));
    const before = chart.chart.getOption();
    chart.render(updated, preset);
    const after = chart.chart.getOption();
    assert.deepEqual(
      after.series[0].data.map((point) => point[1]),
      [4, 10, null],
    );
    assert.equal(after.title[0].text, preset.panels[0].title);
    assert.deepEqual(
      after.dataZoom.map((item) => [item.start, item.end]),
      before.dataZoom.map((item) => [item.start, item.end]),
    );
    assert.deepEqual(
      after.yAxis.map((axis) => [axis.min, axis.max]),
      before.yAxis.map((axis) => [axis.min, axis.max]),
    );
    assert.equal(after.legend[0].selected.pressure, false);
    chart.render(raw, preset);
    assert.equal(chart.chart.getOption().series[0].data.at(-1)[1], null);
  } finally {
    chart.chart.dispose();
  }
});

test("the configured time column controls ordering and reports missing columns", async () => {
  const entity = {
    id: "custom",
    file: new File(
      [
        "ts,recorded_at,pressure\n2020-01-01,2025-01-03,\n2020-01-02,2025-01-01,4\n2020-01-03,2025-01-02,9",
      ],
      "custom.csv",
    ),
  };
  const data = await loadEntity(entity, { timeColumn: "recorded_at" }, [
    "pressure",
  ]);
  assert.equal(data.timeColumn, "recorded_at");
  assert.deepEqual(
    data.rows.map((row) => row.pressure),
    ["4", "9", null],
  );
  await assert.rejects(
    loadEntity(entity, { timeColumn: "missing_time" }),
    /Check dataset settings/,
  );
});

test("the app restores a session and keeps its layout through dataset reloads and entity changes", async () => {
  const savedStorage = storage();
  const previousStorage = globalThis.localStorage;
  const previousElement = globalThis.HTMLElement;
  globalThis.localStorage = savedStorage;
  try {
    const saved = {
      datasetId: "dataset-7",
      entityId: "well-42",
      layout: layout(),
      namedPresetId: "shared",
    };
    saveWorkspace(saved);
    const config = () => ({
      ...emptyConfig(),
      presets: [
        {
          id: "shared",
          name: "Shared",
          layout: structuredClone(saved.layout),
          entities: {},
        },
      ],
    });
    const nodes = new Map();
    class Node {
      querySelector(selector) {
        return node(selector.slice(1));
      }
      querySelectorAll() {
        return [];
      }
      hidden = false;
      inert = false;
      value = "";
      checked = false;
      disabled = false;
      innerHTML = "";
      textContent = "";
      dataset = {};
      style = {};
      children = [];
      listeners = new Map();
      attributes = new Map();
      classList = { add() {}, remove() {}, toggle() {} };
      addEventListener(name, callback) {
        this.listeners.set(name, callback);
      }
      setAttribute(name, value) {
        this.attributes.set(name, value);
      }
      focus() {}
    }
    const node = (id) => {
      if (!nodes.has(id)) nodes.set(id, new Node());
      return nodes.get(id);
    };
    node("charts-view").children = [
      node("entity-loading"),
      new Node(),
      new Node(),
      new Node(),
    ];
    globalThis.HTMLElement = Node;
    const document = {
      getElementById: node,
      addEventListener() {},
    };
    const window = { addEventListener() {}, removeEventListener() {} };
    const files = ["well-1", "well-42"].map(
      (id) =>
        new File(
          ["recorded_at,pressure\n2025-01-01,4\n2025-01-02,"],
          `${id}.csv`,
        ),
    );
    const sources = files.map((file) => ({ path: file.name, file }));
    const renders = [];
    const noted = {
      categoryMarkers: [],
      panels: [{ ...saved.layout.panels[0], id: "noted" }],
    };
    const shapes = [{ id: "one", panel: "noted", axis: "left", points: [] }];
    const notes = new Map();
    let shown;
    let keep;
    let notesSaved = 0;
    let release;
    let nextRead;
    let datasetActions;
    const dependencies = {
      "./folder": {},
      "./chart": {
        ExplorerChart: class {
          setInteraction() {}
          onRepaint() {}
          render(data, preset) {
            renders.push({ data, preset: structuredClone(preset) });
          }
        },
      },
      "./app-shell": { renderAppShell() {} },
      "./ui/panel-resizer": { installPanelResizers() {} },
      "./notes/model": await loadSource("notes/model"),
      "./notes/layer": {
        NotesLayer: class {
          constructor(_element, _chart, changed) {
            keep = changed;
          }
          setTool() {}
          show(current) {
            shown = current;
          }
        },
      },
      "./ui/select-menu": {
        installSelectMenus() {
          return () => {};
        },
      },
      "./elements": await loadSource("app/elements"),
      "./entity-list": await loadSource("app/entity-list"),
      "./notes-saver": await loadSource("app/notes-saver"),
      "./ui/tooltips": { installTooltips() {} },
      "./config": await loadSource("config"),
      "./inspector/controller": {
        ChartInspector: class {
          render() {}
          clear() {}
        },
      },
      "./dataset-manager": {
        DatasetManager: class {
          constructor(_controls, actions) {
            datasetActions = actions;
          }
          async refresh() {}
        },
      },
      "./preset-manager": {
        PresetManager: class {
          render() {}
          markClean() {}
          async confirmLeave() {
            return true;
          }
        },
      },
      "./data": {
        ...(await loadSource("data")),
        loadEntity: async (...args) => {
          if (nextRead) {
            const pending = nextRead;
            nextRead = null;
            await pending;
          }
          return loadEntity(...args);
        },
      },
      "./palette": await loadSource("palette"),
      "./presets": await loadSource("presets"),
      "./workspace-state": await loadSource("workspace-state"),
      "./datasets": {
        listDatasets: async () => [
          {
            id: saved.datasetId,
            name: "Telemetry",
            folderName: "data",
            fileType: "csv",
          },
        ],
        openDataset: async (id) => ({
          files: sources,
          config: config(),
          configError: null,
          save: async () => "saved",
          notes,
          notesError: null,
          writable: true,
          saveNotes: async () => {
            notesSaved++;
            return "saved";
          },
          record: {
            id,
            name: "Telemetry",
            fileType: "csv",
            timeColumn: "recorded_at",
          },
        }),
      },
    };
    let code = ts.transpileModule(
      readFileSync(
        new URL("../src/app/mount-viewer.ts", import.meta.url),
        "utf8",
      ),
      {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
        },
      },
    ).outputText;
    const parsed = ts.createSourceFile(
      "main.js",
      code,
      ts.ScriptTarget.ES2022,
      true,
    );
    for (const statement of [...parsed.statements].reverse()) {
      if (!ts.isImportDeclaration(statement)) continue;
      const binding = statement.importClause?.namedBindings?.getText(parsed);
      const replacement = binding
        ? `const ${binding} = deps[${JSON.stringify(statement.moduleSpecifier.text.replace(/^\.\.\//, "./"))}];`
        : "";
      code =
        code.slice(0, statement.getStart(parsed)) +
        replacement +
        code.slice(statement.end);
    }
    code =
      code
        .replace("export function mountViewer", "function mountViewer")
        .replace("import.meta.env.BASE_URL", '"/"') +
      '; mountViewer(document.getElementById("app"));';
    new Function("document", "window", "HTMLElement", "Element", "deps", code)(
      document,
      window,
      Node,
      Node,
      dependencies,
    );
    const waitLoaded = async (count) => {
      for (
        let i = 0;
        i < 100 && (renders.length < count || !node("entity-loading").hidden);
        i++
      )
        await new Promise((resolve) => setTimeout(resolve, 5));
      assert.ok(renders.length >= count, node("status").textContent);
      assert.equal(node("entity-loading").hidden, true);
    };
    await waitLoaded(1);
    assert.equal(renders.at(-1).data.entity.id, "well-42");
    assert.equal(renders.at(-1).data.timeColumn, "recorded_at");
    assert.equal(node("status").textContent, "Loaded well-42");
    assert.deepEqual(renders.at(-1).preset, saved.layout);
    nextRead = new Promise((resolve) => {
      release = resolve;
    });
    void datasetActions.changed(saved.datasetId);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(node("entity-loading").hidden, false);
    assert.ok(
      node("charts-view")
        .children.slice(1)
        .every((child) => child.inert),
    );
    release();
    await waitLoaded(2);
    assert.deepEqual(renders.at(-1).preset, saved.layout);
    assert.equal(renders.at(-1).data.rows.at(-1).pressure, null);
    assert.ok(node("charts-view").children.every((child) => !child.inert));
    const button = new Node();
    button.dataset.entityId = "well-1";
    button.closest = () => button;
    node("entity-list").listeners.get("click")({ target: button });
    await waitLoaded(3);
    assert.equal(renders.at(-1).data.entity.id, "well-1");
    assert.deepEqual(renders.at(-1).preset, saved.layout);
    assert.equal(loadWorkspace().entityId, "well-1");
    assert.equal("forwardFill" in loadWorkspace(), false);
    await datasetActions.open("another-dataset");
    await waitLoaded(4);
    assert.equal(loadWorkspace().datasetId, "another-dataset");
    assert.deepEqual(shown, []);
    notes.set("well-42", { layout: noted, shapes });
    button.dataset.entityId = "well-42";
    node("entity-list").listeners.get("click")({ target: button });
    await waitLoaded(5);
    assert.deepEqual(renders.at(-1).preset, noted, "opens the noted charts");
    assert.deepEqual(shown, shapes);
    keep([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(notes.has("well-42"), false);
    assert.equal(notesSaved, 1);
    notes.set("well-42", { layout: noted, shapes });
    await datasetActions.open("sent-dataset");
    await waitLoaded(6);
    assert.equal(
      renders.at(-1).data.entity.id,
      "well-42",
      "not the first file",
    );
    assert.deepEqual(shown, shapes);
  } finally {
    globalThis.localStorage = previousStorage;
    globalThis.HTMLElement = previousElement;
  }
});
