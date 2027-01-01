import { newPanel, newSeries } from "../data";
import { nextPaletteColor } from "../palette";
import type { EntityData, LayoutPreset, PanelSpec, SeriesSpec } from "../types";
import { renderInspector } from "./view";

export interface InspectorContext {
  data: () => EntityData | null;
  layout: () => LayoutPreset | null;
  changed: () => void;
}

/** Owns editor interactions; persistence, dataset loading and navigation stay in the app. */
export class ChartInspector {
  constructor(
    private readonly root: HTMLElement,
    private readonly context: InspectorContext,
  ) {
    root.addEventListener("click", (event) => {
      this.click(event);
    });
    root.addEventListener("change", (event) => {
      this.change(event);
    });
  }
  render(data: EntityData, layout: LayoutPreset): void {
    renderInspector(this.root, data, layout);
  }
  clear(message = "No file open."): void {
    this.root.innerHTML = `<p class="inspector-empty">${message}</p>`;
  }
  private addPanel(): void {
    const layout = this.context.layout();
    if (!layout || !this.context.data()) return;
    layout.panels.push(newPanel());
    this.context.changed();
  }
  private click(event: MouseEvent): void {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>("button[data-action]")
        : null;
    const layout = this.context.layout(),
      data = this.context.data();
    if (!button || !layout || !data) return;
    event.preventDefault();
    const panel = this.panel(button, layout);
    const series = panel?.series.find(
      (item) =>
        item.id ===
        button.closest<HTMLElement>("[data-series-id]")?.dataset.seriesId,
    );
    switch (button.dataset.action) {
      case "remove-panel":
        if (panel)
          layout.panels = layout.panels.filter((item) => item !== panel);
        break;
      case "move-panel-up":
      case "move-panel-down": {
        const from = panel ? layout.panels.indexOf(panel) : -1;
        const to = from + (button.dataset.action === "move-panel-up" ? -1 : 1);
        if (from >= 0 && to >= 0 && to < layout.panels.length)
          [layout.panels[from], layout.panels[to]] = [
            layout.panels[to],
            layout.panels[from],
          ];
        break;
      }
      case "add-series": {
        const numeric = data.columns.filter(
          (column) => column.kind === "numeric",
        );
        const column = numeric.find((column) => !column.empty) ?? numeric.at(0);
        if (panel && column)
          panel.series.push(newSeries(column.name, nextPaletteColor(layout)));
        break;
      }
      case "remove-series":
        if (panel && series)
          panel.series = panel.series.filter((item) => item !== series);
        break;
      case "add-panel":
        this.addPanel();
        return;
      case "remove-marker": {
        const column = button.closest<HTMLElement>("[data-marker-column]")
          ?.dataset.markerColumn;
        layout.categoryMarkers = layout.categoryMarkers.filter(
          (marker) => marker.column !== column,
        );
        break;
      }
      default:
        return;
    }
    this.context.changed();
  }
  private addMarker(column: string): void {
    const layout = this.context.layout();
    if (!layout || !column) return;
    if (layout.categoryMarkers.some((marker) => marker.column === column))
      return;
    layout.categoryMarkers.push({
      column,
      label: column,
      color: nextPaletteColor(layout),
      enabled: true,
    });
    this.context.changed();
  }
  private change(event: Event): void {
    const picked = event.target;
    // Choosing a column in "Add marker" is the whole action.
    if (
      picked instanceof HTMLSelectElement &&
      picked.id === "new-marker-column"
    ) {
      this.addMarker(picked.value);
      return;
    }
    const target = event.target,
      layout = this.context.layout();
    if (
      !(
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement
      ) ||
      !layout
    )
      return;
    const panel = this.panel(target, layout);
    const series = panel?.series.find(
      (item) =>
        item.id ===
        target.closest<HTMLElement>("[data-series-id]")?.dataset.seriesId,
    );
    const marker = layout.categoryMarkers.find(
      (item) =>
        item.column ===
        target.closest<HTMLElement>("[data-marker-column]")?.dataset
          .markerColumn,
    );
    switch (target.dataset.field) {
      case "panel-title":
        if (panel) panel.title = target.value;
        break;
      case "panel-height":
        if (panel) panel.height = bounded(target.value, 0.5, 4, 1);
        break;
      case "series-column":
        if (series) {
          if (series.label === series.column) series.label = target.value;
          series.column = target.value;
        }
        break;
      case "series-label":
        if (series) series.label = target.value;
        break;
      case "series-mode":
        if (series)
          series.mode =
            target.value === "scatter" || target.value === "line-scatter"
              ? target.value
              : "line";
        break;
      case "series-axis":
        if (series) series.axis = target.value === "right" ? "right" : "left";
        break;
      case "series-color":
        if (series) series.color = target.value;
        break;
      case "series-line-width":
        if (series) series.lineWidth = bounded(target.value, 0.5, 12, 1.5);
        break;
      case "series-marker-size":
        if (series) series.markerSize = bounded(target.value, 1, 30, 5);
        break;
      case "series-marker-shape":
        if (series) series.markerShape = validShape(target.value);
        break;
      case "marker-enabled":
        if (marker && target instanceof HTMLInputElement)
          marker.enabled = target.checked;
        break;
      case "marker-label":
        if (marker) marker.label = target.value;
        break;
      case "marker-color":
        if (marker) marker.color = target.value;
        break;
      default:
        return;
    }
    this.context.changed();
  }
  private panel(element: Element, layout: LayoutPreset): PanelSpec | undefined {
    return layout.panels.find(
      (panel) =>
        panel.id ===
        element.closest<HTMLElement>("[data-panel-id]")?.dataset.panelId,
    );
  }
}
function bounded(
  value: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.min(max, Math.max(min, number))
    : fallback;
}
function validShape(value: string): SeriesSpec["markerShape"] {
  return [
    "circle",
    "rect",
    "roundRect",
    "triangle",
    "diamond",
    "pin",
    "arrow",
  ].includes(value)
    ? (value as SeriesSpec["markerShape"])
    : "circle";
}
