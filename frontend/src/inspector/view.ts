import type {
  CategoryMarkerSpec,
  EntityData,
  LayoutPreset,
  PanelSpec,
  SeriesSpec,
} from "../types";
import { escapeHtml, options, labeledOptions } from "../ui/html";
import { icon } from "../ui/icons";
import { colorInput } from "../ui/color-input";

export function renderInspector(
  root: HTMLElement,
  data: EntityData,
  preset: LayoutPreset,
): void {
  const active =
    document.activeElement instanceof HTMLElement &&
    root.contains(document.activeElement)
      ? document.activeElement
      : null;
  const control = active?.matches("[data-field]")
    ? active
    : active
        ?.closest(".ui-select")
        ?.querySelector<HTMLElement>("select[data-field]");
  const focus = control
    ? {
        field: control.dataset.field,
        panel: control.closest<HTMLElement>("[data-panel-id]")?.dataset.panelId,
        series:
          control.closest<HTMLElement>("[data-series-id]")?.dataset.seriesId,
        marker: control.closest<HTMLElement>("[data-marker-column]")?.dataset
          .markerColumn,
        start:
          control instanceof HTMLInputElement ? control.selectionStart : null,
        end: control instanceof HTMLInputElement ? control.selectionEnd : null,
      }
    : null;
  const scrollRoot = root.closest<HTMLElement>(".editor-sidebar") ?? root;
  const scrollTop = scrollRoot.scrollTop;
  const expanded = new Map(
    Array.from(
      root.querySelectorAll<HTMLDetailsElement>(
        "details[data-inspector-section]",
      ),
      (detail) => [detail.dataset.inspectorSection, detail.open],
    ),
  );
  const numericColumns = data.columns
    .filter((column) => column.kind === "numeric")
    .map((column) => column.name);
  const categoryColumns = data.columns
    .filter(
      (column) =>
        column.kind === "categorical" &&
        !preset.categoryMarkers.some((marker) => marker.column === column.name),
    )
    .map((column) => column.name);
  root.innerHTML = `
    <div class="add-actions">
      <button class="kit-button kit-button--secondary kit-button--medium" type="button" data-action="add-panel">Add subplot</button>
      <select id="new-marker-column" data-searchable aria-label="Add marker" ${categoryColumns.length === 0 ? "disabled" : ""}>
        <option value="" hidden selected>Add marker</option>${options(categoryColumns)}
      </select>
    </div>
    ${
      preset.categoryMarkers.length
        ? `<details class="marker-group" data-inspector-section="markers" open>
      <summary>${icon("down", 14)}Markers<span class="count">${preset.categoryMarkers.length}</span></summary>
      <div class="marker-list">${preset.categoryMarkers.map(markerCard).join("")}</div>
    </details>`
        : ""
    }
    <section class="editor-section">
      ${preset.panels.map((panel, index) => panelCard(panel, index, preset.panels.length, numericColumns)).join("") || '<p class="muted">No subplots yet.</p>'}
    </section>
  `;
  for (const detail of root.querySelectorAll<HTMLDetailsElement>(
    "details[data-inspector-section]",
  )) {
    if (expanded.has(detail.dataset.inspectorSection))
      detail.open = expanded.get(detail.dataset.inspectorSection) ?? false;
  }
  scrollRoot.scrollTop = scrollTop;
  if (focus) {
    const replacement = Array.from(
      root.querySelectorAll<HTMLElement>("[data-field]"),
    ).find(
      (element) =>
        element.dataset.field === focus.field &&
        element.closest<HTMLElement>("[data-panel-id]")?.dataset.panelId ===
          focus.panel &&
        element.closest<HTMLElement>("[data-series-id]")?.dataset.seriesId ===
          focus.series &&
        element.closest<HTMLElement>("[data-marker-column]")?.dataset
          .markerColumn === focus.marker,
    );
    if (replacement instanceof HTMLInputElement) {
      replacement.focus({ preventScroll: true });
      if (
        focus.start !== null &&
        focus.end !== null &&
        ["text", "search"].includes(replacement.type)
      )
        replacement.setSelectionRange(focus.start, focus.end);
    } else if (replacement) {
      // Select enhancement runs after the DOM update; then restore its visible trigger.
      queueMicrotask(() => {
        queueMicrotask(() =>
          replacement
            .closest(".ui-select")
            ?.querySelector<HTMLButtonElement>("button")
            ?.focus({ preventScroll: true }),
        );
      });
    }
  }
}

function panelCard(
  panel: PanelSpec,
  index: number,
  count: number,
  numericColumns: string[],
): string {
  const signals = panel.series
    .map((series) => series.label.trim() || series.column)
    .join(" · ");
  const customTitle = panel.title.trim();
  const title =
    customTitle && !/^(?:Chart|Subplot)(?:\s+\d+)?$/i.test(customTitle)
      ? customTitle
      : signals || "Empty subplot";
  const subtitle =
    panel.series.map((series) => series.column).join(" · ") || "No charts";
  return `
    <details class="panel-card" data-panel-id="${panel.id}" data-inspector-section="panel:${panel.id}" open>
      <summary class="panel-card-header"><span class="panel-heading"><svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m6 8 4 4 4-4" /></svg><span class="panel-number">${index + 1}</span><span class="panel-caption"><strong title="${escapeHtml(title)}">${escapeHtml(title)}</strong>${subtitle === title ? "" : `<span class="panel-subtitle" title="${escapeHtml(subtitle)}">${escapeHtml(subtitle)}</span>`}</span></span>
        <span class="panel-actions">
          ${arrowButton("up", "Move subplot up", index === 0)}
          ${arrowButton("down", "Move subplot down", index === count - 1)}
          <button class="inspector-icon danger" data-action="remove-panel" title="Remove subplot" aria-label="Remove subplot">${icon("trash")}</button>
        </span>
      </summary>
      <div class="panel-card-body">
      <div class="panel-basic-fields"><label>Title<input data-field="panel-title" value="${escapeHtml(panel.title)}" /></label>
      <label>Height<input data-field="panel-height" type="number" min="0.5" max="4" step="0.1" value="${panel.height}" /></label></div>
      <div class="series-list">
        <p class="control-label">Charts <span class="count">${panel.series.length}</span></p>
      ${panel.series.map((spec) => seriesCard(spec, numericColumns)).join("") || '<p class="muted">Add a numeric column to this subplot.</p>'}
      </div>
      <button class="add-signal-button kit-button kit-button--secondary kit-button--small" data-action="add-series" ${numericColumns.length === 0 ? "disabled" : ""}>Add chart</button>
      </div>
    </details>
  `;
}

function seriesCard(spec: SeriesSpec, numericColumns: string[]): string {
  const lineWidth = spec.lineWidth ?? 1.5;
  const markerSize = spec.markerSize ?? 5;
  const markerShape = spec.markerShape ?? "circle";
  return `
    <div class="series-card" data-series-id="${spec.id}">
      <div class="signal-source-row">
        <label>Column<select data-field="series-column" data-searchable aria-label="Chart column">${numericColumns.includes(spec.column) ? "" : `<option value="${escapeHtml(spec.column)}" selected>${escapeHtml(spec.column)} (unavailable)</option>`}${options(numericColumns, spec.column)}</select></label>
        <label>Color${colorInput("series-color", spec.color, "Chart color", "signal-color")}</label>
        <button class="inspector-icon danger" data-action="remove-series" title="Remove chart" aria-label="Remove chart">${icon("trash")}</button>
      </div>
      <label class="signal-name-field">Display name<input data-field="series-label" value="${escapeHtml(spec.label)}" /></label>
      <label>Style<select data-field="series-mode">${labeledOptions(["line", "scatter", "line-scatter"], { line: "Line", scatter: "Scatter", "line-scatter": "Line + scatter" }, spec.mode)}</select></label>
      <label>Y axis<select data-field="series-axis">${labeledOptions(["left", "right"], { left: "Left", right: "Right" }, spec.axis)}</select></label>
      <details class="signal-appearance" data-inspector-section="series:${spec.id}:appearance"><summary>${icon("down", 14)}Appearance</summary><div class="signal-appearance-fields">
      <label>Line width<input data-field="series-line-width" type="number" min="0.5" max="12" step="0.5" value="${lineWidth}" /></label>
      <label>Point size<input data-field="series-marker-size" type="number" min="1" max="30" step="1" value="${markerSize}" /></label>
      <label>Point shape<select data-field="series-marker-shape">${labeledOptions(["circle", "rect", "roundRect", "triangle", "diamond", "pin", "arrow"], { circle: "Circle", rect: "Square", roundRect: "Rounded square", triangle: "Triangle", diamond: "Diamond", pin: "Pin", arrow: "Arrow" }, markerShape)}</select></label>
      </div></details>
    </div>
  `;
}

function markerCard(marker: CategoryMarkerSpec): string {
  return `
    <div class="marker-card${marker.enabled ? "" : " is-disabled"}" data-marker-column="${escapeHtml(marker.column)}">
      <div class="marker-card-heading">
        <label class="marker-toggle"><input data-field="marker-enabled" type="checkbox" ${marker.enabled ? "checked" : ""} /><span title="${escapeHtml(marker.column)}">${escapeHtml(marker.column)}</span></label>
        <button class="marker-remove" data-action="remove-marker" title="Remove marker" aria-label="Remove ${escapeHtml(marker.column)} marker">${icon("trash")}</button>
      </div>
      <div class="marker-card-fields">
        <label class="marker-name-field"><span>Label</span><input data-field="marker-label" value="${escapeHtml(marker.label)}" aria-label="${escapeHtml(marker.column)} marker label" /></label>
        <label class="marker-color-field"><span>Color</span>${colorInput("marker-color", marker.color, `${marker.column} marker color`)}</label>
      </div>
    </div>
  `;
}

/** The kit's square arrow button, the same drawing turned up or down. */
function arrowButton(
  direction: "up" | "down",
  label: string,
  disabled: boolean,
): string {
  return `<button class="kit-button kit-button--secondary kit-button--small kit-button--arrow" type="button" data-action="move-panel-${direction}" title="${label}" aria-label="${label}" ${disabled ? "disabled" : ""}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" transform="rotate(${direction === "up" ? 270 : 90})" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></button>`;
}
