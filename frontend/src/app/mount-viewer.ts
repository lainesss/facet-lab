import { ExplorerChart } from "../chart";
import type { Interaction } from "../chart";
import { NotesLayer } from "../notes/layer";
import { earliestTime, isZoned, setShapes, showsNotes } from "../notes/model";
import type { Notes, Shape, ShapeKind } from "../notes/model";
import { loadWorkspace, saveWorkspace } from "../workspace-state";
import type { WorkspaceState } from "../workspace-state";
import { installSelectMenus } from "../ui/select-menu";
import { installPanelResizers } from "../ui/panel-resizer";
import { installTooltips } from "../ui/tooltips";
import { ChartInspector } from "../inspector/controller";
import { viewerElements } from "./elements";
import { showEntities } from "./entity-list";
import { notesSaver } from "./notes-saver";
import { renderAppShell } from "../app-shell";
import {
  defaultPreset,
  entitiesFromFiles,
  loadEntity,
  neededColumns,
  chartHeight,
} from "../data";
import { listDatasets, openDataset } from "../datasets";
import { folderFromDrop } from "../folder";
import type { SaveResult, SourceFile } from "../folder";
import type { DatasetColumns } from "../dataset-columns";
import { parseLayout } from "../config";
import { PresetStore } from "../presets";
import { DatasetManager } from "../dataset-manager";
import { PresetManager } from "../preset-manager";
import type { EntityData, EntityFile, LayoutPreset } from "../types";
import "../styles.css";

interface NotesFile {
  notes: Notes;
  notesError: string | null;
  writable: boolean;
  saveNotes(): Promise<SaveResult>;
}

interface ExplorerState {
  notesFile: NotesFile | null;
  datasetColumns: DatasetColumns;
  activeDatasetId: string | null;
  store: PresetStore | null;
  entities: EntityFile[];
  selectedEntityId: string | null;
  data: EntityData | null;
  preset: LayoutPreset | null;
  activeNamedPresetId: string | null;
}

interface SourceDescriptor {
  columns: DatasetColumns;
  datasetId: string;
  store: PresetStore;
  notesFile: NotesFile;
}

export function mountViewer(root: HTMLDivElement): void {
  renderAppShell(root, import.meta.env.BASE_URL);

  const elements = viewerElements(root);

  const state: ExplorerState = {
    datasetColumns: {},
    activeDatasetId: null,
    store: null,
    notesFile: null,
    entities: [],
    selectedEntityId: null,
    data: null,
    preset: null,
    activeNamedPresetId: null,
  };
  const chart = new ExplorerChart(elements.chart);
  const notesLayer = new NotesLayer(elements.chart, chart, keepShapes);
  chart.onRepaint(notesLayer.draw);
  const drawButtons = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-draw]"),
  ];
  const saveNotes = notesSaver(
    elements.saveNotes,
    () => state.notesFile,
    setStatus,
  );
  const inspector = new ChartInspector(elements.layoutEditor, {
    data: () => state.data,
    layout: () => state.preset,
    changed: () => {
      renderLoadedEntity();
    },
  });
  const datasetManager = new DatasetManager(elements, {
    activeId: () => state.activeDatasetId,
    open: async (id) => {
      if (state.activeDatasetId !== id && (await presetManager.confirmLeave()))
        await activateDataset(id);
    },
    changed: async (id) => {
      if (state.activeDatasetId === id)
        await activateDataset(id, workspaceSnapshot());
    },
    removed: (id) => {
      if (state.activeDatasetId === id) clearSource();
    },
    failed: (message) => {
      setStatus(message, "error");
    },
  });
  const presetManager = new PresetManager(elements, {
    data: () => state.data,
    layout: () => state.preset,
    presetId: () => state.activeNamedPresetId,
    store: () => state.store,
    select: (layout, id) => {
      state.preset = layout;
      state.activeNamedPresetId = id;
    },
    entityId: () => state.selectedEntityId,
    changed: () => {
      // The list marks the entities that differ inside the chosen preset.
      renderEntityList();
      renderLoadedEntity();
    },
    status: setStatus,
  });

  let restoringWorkspace = true;
  let entityLoadRevision = 0;
  let datasetLoadRevision = 0;
  let interaction: "pan" | "zoom" = "pan";

  installSelectMenus(root);
  installPanelResizers(elements.chartsView);
  installTooltips(document);
  elements.chartPan.addEventListener("click", () => {
    setChartInteraction("pan");
  });
  elements.chartBoxZoom.addEventListener("click", () => {
    setChartInteraction("zoom");
  });
  elements.chartReset.addEventListener("click", () => {
    chart.resetZoom();
  });
  for (const button of drawButtons)
    button.addEventListener("click", () => {
      setChartInteraction("draw", button.dataset.draw as ShapeKind);
    });
  elements.saveNotes.addEventListener("click", saveNotes);

  function setChartInteraction(
    mode: Interaction,
    tool: ShapeKind | null = null,
  ): void {
    // Drawing is a passing tool: a reload returns to moving around.
    if (mode !== "draw") interaction = mode;
    chart.setInteraction(mode);
    notesLayer.setTool(tool);
    for (const [button, selected] of [
      [elements.chartPan, mode === "pan"],
      [elements.chartBoxZoom, mode === "zoom"],
      ...drawButtons.map((item) => [item, item.dataset.draw === tool] as const),
    ] as const) {
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    elements.chart.classList.toggle("is-drawing", mode === "draw");
    rememberWorkspace();
  }

  function keepShapes(shapes: Shape[]): void {
    const file = state.notesFile;
    if (!file || !state.data || !state.preset) return;
    setShapes(file.notes, state.data.entity.id, state.preset, shapes);
    renderEntityList();
    // Without write access every save is a download, so it waits for a click.
    if (file.writable && !file.notesError) saveNotes();
    else elements.saveNotes.hidden = false;
  }

  elements.retryDataset.addEventListener(
    "click",
    () => void openSelectedDataset(),
  );
  elements.datasetSelect.addEventListener(
    "change",
    () => void openSelectedDataset(),
  );
  elements.entityFilter.addEventListener("input", renderEntityList);
  elements.entityList.addEventListener(
    "click",
    (event) => void selectEntityFromList(event),
  );
  const dragOver = (event: DragEvent): void => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    elements.dropOverlay.hidden = false;
  };
  const dragLeave = (event: DragEvent): void => {
    if (!event.relatedTarget) elements.dropOverlay.hidden = true;
  };
  const drop = (event: DragEvent): void => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    elements.dropOverlay.hidden = true;
    // An open dialog is about another folder: finish it first.
    if (document.querySelector("dialog[open]")) return;
    folderFromDrop(event.dataTransfer)
      .then((folder) => {
        if (!folder) throw new Error("Drop a folder, not separate files.");
        return datasetManager.add(folder);
      })
      .catch((error: unknown) => {
        setStatus(
          error instanceof Error ? error.message : "Could not open the folder.",
          "error",
        );
      });
  };
  window.addEventListener("dragover", dragOver);
  window.addEventListener("dragleave", dragLeave);
  window.addEventListener("drop", drop);
  void initializeDatasets();

  async function initializeDatasets(): Promise<void> {
    const saved = loadWorkspace();
    try {
      setChartInteraction(saved?.interaction ?? "pan");
      await datasetManager.refresh();
      if (
        saved?.datasetId &&
        (await listDatasets()).some((dataset) => dataset.id === saved.datasetId)
      ) {
        await activateDataset(saved.datasetId, saved);
      }
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not load datasets.",
        "error",
      );
    } finally {
      restoringWorkspace = false;
      // A temporarily unavailable folder must not erase the saved working layout.
      if (!saved?.datasetId || state.activeDatasetId) rememberWorkspace();
    }
  }

  function rememberWorkspace(): void {
    if (restoringWorkspace) return;
    saveWorkspace(workspaceSnapshot());
  }

  function workspaceSnapshot(): WorkspaceState {
    return {
      datasetId: state.activeDatasetId,
      entityId: state.selectedEntityId,
      layout: state.preset,
      namedPresetId: state.activeNamedPresetId,
      interaction,
    };
  }

  function setEntityLoading(loading: boolean, message = "Loading data…"): void {
    elements.entityLoading.hidden = !loading;
    elements.entityLoadingMessage.textContent = message;
    elements.chartsView.setAttribute("aria-busy", String(loading));
    for (const child of Array.from(elements.chartsView.children)) {
      if (child instanceof HTMLElement && child !== elements.entityLoading)
        child.inert = loading;
    }
  }

  async function openSelectedDataset(): Promise<void> {
    const id = elements.datasetSelect.value;
    if (id !== state.activeDatasetId && !(await presetManager.confirmLeave())) {
      // Rebuilt, not assigned: the visible control follows the list.
      await datasetManager.refresh();
      return;
    }
    if (id === "") {
      clearSource();
      return;
    }
    await activateDataset(id);
  }

  async function activateDataset(
    id: string,
    restored?: WorkspaceState,
  ): Promise<void> {
    const revision = ++datasetLoadRevision;
    ++entityLoadRevision;
    setEntityLoading(true, "Opening dataset…");
    setStatus("Opening dataset…", "loading");
    try {
      const source = await openDataset(id);
      if (revision !== datasetLoadRevision) return;
      const { record } = source;
      const opened = setSource(source.files, {
        columns: record,
        datasetId: record.id,
        store: new PresetStore(source.config, () => source.save()),
        notesFile: source,
      });
      if (!opened) return;
      // Nothing can be drawn without it, so ask for it at once.
      if (!record.timeColumn) void datasetManager.editDataset(record.id);
      if (
        restored &&
        state.entities.some((entity) => entity.id === restored.entityId)
      )
        state.selectedEntityId = restored.entityId;
      const presets = state.store?.list() ?? [];
      state.activeNamedPresetId =
        presets.find((preset) => preset.id === restored?.namedPresetId)?.id ??
        presets.at(0)?.id ??
        null;
      // Unsaved changes survive a reload: they stay on screen, still unsaved.
      const shown =
        restored?.entityId === state.selectedEntityId &&
        restored.namedPresetId === state.activeNamedPresetId
          ? restored.layout
          : null;
      // Charts brought up by a file's shapes are not something to save.
      const noted = source.notes.get(state.selectedEntityId ?? "")?.layout;
      const draft =
        noted &&
        JSON.stringify(parseLayout(noted)) ===
          JSON.stringify(parseLayout(shown))
          ? null
          : shown;
      if (draft && state.activeNamedPresetId) {
        state.preset = draft;
        presetManager.markClean(
          state.store?.layout(
            state.activeNamedPresetId,
            state.selectedEntityId ?? undefined,
          ) ?? defaultPreset(),
        );
      }
      renderEntityList();
      elements.datasetSelect.value = record.id;
      await loadSelectedEntity(state.preset !== null, true);
      const ignored = source.configError ?? source.notesError;
      if (ignored) setStatus(ignored, "error");
    } catch (error) {
      if (revision !== datasetLoadRevision) return;
      clearSource();
      // The folder stays selected, so it can be opened with a click or removed.
      elements.datasetSelect.value = id;
      elements.retryDataset.hidden = false;
      setStatus(
        error instanceof Error ? error.message : "Could not open dataset.",
        "error",
      );
    } finally {
      if (revision === datasetLoadRevision) setEntityLoading(false);
    }
  }

  function clearSource(): void {
    ++datasetLoadRevision;
    ++entityLoadRevision;
    setEntityLoading(false);
    state.activeDatasetId = null;
    elements.retryDataset.hidden = true;
    state.datasetColumns = {};
    state.store = null;
    state.notesFile = null;
    elements.saveNotes.hidden = true;
    state.entities = [];
    state.selectedEntityId = null;
    state.data = null;
    state.preset = null;
    state.activeNamedPresetId = null;
    elements.datasetSelect.value = "";
    elements.entityFilter.value = "";
    elements.entityFilter.disabled = true;
    renderEntityList();
    elements.entityList.textContent = "No dataset selected.";
    elements.status.textContent = "";
    elements.status.removeAttribute("title");
    delete elements.status.dataset.kind;
    renderLoadedEntity();
  }

  function setSource(files: SourceFile[], source: SourceDescriptor): boolean {
    ++entityLoadRevision;
    const entities = entitiesFromFiles(files);
    if (entities.length === 0) {
      clearSource();
      setStatus(
        "No files match the selected format in this dataset folder.",
        "error",
      );
      return false;
    }
    // A file with shapes comes first: it is what the reader was sent to see.
    const first =
      entities.find(({ id }) => source.notesFile.notes.has(id)) ?? entities[0];
    state.activeDatasetId = source.datasetId;
    elements.retryDataset.hidden = true;
    state.datasetColumns = source.columns;
    state.entities = entities;
    state.store = source.store;
    state.notesFile = source.notesFile;
    elements.saveNotes.hidden = true;
    state.selectedEntityId = first.id;
    state.data = null;
    state.preset = null;
    state.activeNamedPresetId = null;
    elements.entityFilter.disabled = false;
    renderEntityList();
    return true;
  }

  /** `opening` a file, unlike reloading columns, brings up its noted charts. */
  async function loadSelectedEntity(
    preserveLayout = false,
    opening = false,
  ): Promise<void> {
    const selected = selectedEntity();
    if (selected === null) {
      return;
    }
    const revision = ++entityLoadRevision;
    setEntityLoading(true, `Loading ${selected.id}…`);
    setStatus(`Loading ${selected.id}…`, "loading");
    const kept = preserveLayout ? state.preset : null;
    const presetId = state.activeNamedPresetId;
    const chosen =
      kept ??
      (presetId ? state.store?.layout(presetId, selected.id) : null) ??
      defaultPreset();
    const note = opening ? state.notesFile?.notes.get(selected.id) : undefined;
    // Shapes are shown on the charts they were drawn on.
    const noted = note && !showsNotes(chosen, note) ? note.layout : null;
    const layout = noted ?? chosen;
    try {
      const data = await loadEntity(
        selected,
        state.datasetColumns,
        neededColumns(layout),
      );
      if (selectedEntity() !== selected || revision !== entityLoadRevision) {
        return;
      }
      state.data = data;
      if (noted || !kept) {
        state.preset = structuredClone(layout);
        presetManager.markClean(layout);
      }
      setStatus(`Loaded ${selected.id}`, "success");
      renderLoadedEntity();
    } catch (error) {
      if (selectedEntity() !== selected || revision !== entityLoadRevision)
        return;
      state.data = null;
      if (!preserveLayout) {
        state.preset = null;
      }
      setStatus(
        error instanceof Error ? error.message : "Failed to load file.",
        "error",
      );
      renderLoadedEntity();
    } finally {
      if (revision === entityLoadRevision) setEntityLoading(false);
    }
  }

  function renderLoadedEntity(): void {
    rememberWorkspace();
    const data = state.data;
    const preset = state.preset;
    if (
      data &&
      preset &&
      neededColumns(preset).some((column) => !data.loaded.includes(column))
    ) {
      void loadSelectedEntity(true);
      return;
    }
    const enabled = data !== null && preset !== null;
    presetManager.render();
    elements.chartPan.disabled = !enabled;
    elements.chartBoxZoom.disabled = !enabled;
    elements.chartReset.disabled = !enabled;
    for (const button of drawButtons)
      button.disabled = !enabled || Boolean(state.notesFile?.notesError);
    if (!enabled) {
      elements.dataSummary.textContent = "";
      inspector.clear();
      chart.emptyText = "";
      // The height of the last charts would leave a page of blank space.
      elements.chart.style.height = "";
      chart.render(emptyData(), emptyPreset());
      notesLayer.show([], false);
      return;
    }

    elements.dataSummary.textContent = `${data.rows.length.toLocaleString("en-US")} rows`;
    elements.chart.style.height = `${chartHeight(preset.panels)}px`;
    // Charts belong to a preset, so there is nothing to add them to without one.
    const homeless = !state.activeNamedPresetId && preset.panels.length === 0;
    if (homeless) inspector.clear("Add a preset to start.");
    else inspector.render(data, preset);
    chart.emptyText = homeless
      ? "Press New preset to start"
      : "Press Add subplot to create one";
    const shapes = state.notesFile?.notes.get(data.entity.id)?.shapes ?? [];
    chart.render(data, preset, earliestTime(shapes));
    notesLayer.show(shapes, isZoned(data.rows[0]?.[data.timeColumn]));
  }

  function renderEntityList(): void {
    const preset = state.activeNamedPresetId;
    showEntities(elements, {
      entities: state.entities,
      selectedId: state.selectedEntityId,
      hasOwnCharts: (id) =>
        Boolean(preset && state.store?.hasOwnLayout(preset, id)),
      shapeCount: (id) => state.notesFile?.notes.get(id)?.shapes.length ?? 0,
    });
  }

  async function selectEntityFromList(event: MouseEvent): Promise<void> {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("button[data-entity-id]")
        : null;
    const id = button?.dataset.entityId;
    if (id === undefined || id === state.selectedEntityId) {
      return;
    }
    if (!(await presetManager.confirmLeave())) return;
    state.selectedEntityId = id;
    state.preset = null;
    renderEntityList();
    rememberWorkspace();
    void loadSelectedEntity(false, true);
  }

  function selectedEntity(): EntityFile | null {
    return (
      state.entities.find((entity) => entity.id === state.selectedEntityId) ??
      null
    );
  }

  function setStatus(
    message: string,
    kind: "loading" | "success" | "error",
  ): void {
    elements.status.textContent = message;
    // Shown on hover when the line is too long for its place.
    elements.status.title = message;
    elements.status.dataset.kind = kind;
  }

  function emptyData(): EntityData {
    return {
      entity: { id: "", file: new File([], "empty.csv") },
      timeColumn: "time",
      rows: [],
      columns: [],
      loaded: [],
    };
  }

  function emptyPreset(): LayoutPreset {
    return { panels: [], categoryMarkers: [] };
  }
}
