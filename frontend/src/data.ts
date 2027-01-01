import { numericValue, readColumns } from "./tabular-data";
import { timeOf } from "./time";
import type { DatasetColumns } from "./dataset-columns";
import type { SourceFile } from "./folder";
import type {
  DataRow,
  EntityData,
  EntityFile,
  LayoutPreset,
  PanelSpec,
  SeriesSpec,
} from "./types";

/** Treat every file as an independent entity named by its path in the folder. */
export function entitiesFromFiles(files: SourceFile[]): EntityFile[] {
  return files
    .filter(({ path }) => /\.(csv|parquet)$/i.test(path))
    .map(({ path, file }) => ({
      id: path.replace(/\.(csv|parquet)$/i, ""),
      file,
    }))
    .sort((left, right) => left.id.localeCompare(right.id, "en"));
}

/** The columns a layout draws, which are the only ones worth loading. */
export function neededColumns(layout: LayoutPreset): string[] {
  return [
    ...new Set([
      ...layout.panels.flatMap((panel) =>
        panel.series.map((spec) => spec.column),
      ),
      ...layout.categoryMarkers
        .filter((marker) => marker.enabled)
        .map((marker) => marker.column),
    ]),
  ];
}

function isTimestamp(value: string | null | undefined): boolean {
  return Number.isFinite(timeOf(value));
}

/** Whether the first file with values in the column holds time there. */
export async function holdsTime(
  files: File[],
  column: string,
): Promise<boolean> {
  for (const file of files) {
    const cells = (await readColumns(file, [column])).values.get(column);
    const values = Array.from(cells ?? [], emptyToNull).filter(
      (value) => value !== null,
    );
    if (values.length) return values.some(isTimestamp);
  }
  return false;
}

/** Load the time axis and the requested columns of one entity. */
export async function loadEntity(
  entity: EntityFile,
  options: DatasetColumns = {},
  columns: string[] = [],
): Promise<EntityData> {
  const timeColumn = options.timeColumn?.trim();
  if (!timeColumn)
    throw new Error(
      "Choose a time column in dataset settings before opening time series.",
    );
  const table = await readColumns(entity.file, [timeColumn, ...columns]);
  if (table.rows === 0) {
    throw new Error(`${entity.file.name} has no rows.`);
  }
  if (!table.values.has(timeColumn))
    throw new Error(
      `Time column "${timeColumn}" is missing in ${entity.id}. Check dataset settings.`,
    );
  const loaded = [...table.values];
  // A row without a time has no place on the charts.
  const rows = Array.from({ length: table.rows }, (_, index): DataRow =>
    Object.fromEntries(
      loaded.map(([name, cells]) => [name, emptyToNull(cells[index])]),
    ),
  )
    .map((row) => ({ row, time: timeOf(row[timeColumn]) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((left, right) => left.time - right.time)
    .map(({ row }) => row);
  if (!rows.length) {
    throw new Error(
      `Time column "${timeColumn}" has no valid timestamps in ${entity.id}. Check dataset settings.`,
    );
  }
  return {
    entity,
    timeColumn,
    rows,
    columns: table.columns.filter((column) => column.name !== timeColumn),
    loaded: [...new Set([timeColumn, ...columns])],
  };
}

/**
 * A generic explorer must not guess which numeric field is a useful signal.
 * It starts blank: a saved preset or the user creates the first chart.
 */
export function defaultPreset(): LayoutPreset {
  return {
    panels: [],
    categoryMarkers: [],
  };
}

export function newPanel(): PanelSpec {
  return { id: crypto.randomUUID(), title: "Subplot", height: 1, series: [] };
}

export function newSeries(column: string, color = "#2563eb"): SeriesSpec {
  return {
    id: crypto.randomUUID(),
    column,
    label: column,
    axis: "left",
    mode: "line",
    color,
    lineWidth: 1.5,
    markerSize: 5,
    markerShape: "circle",
  };
}

function emptyToNull(value: string | undefined): string | null {
  const normalized = value?.trim() ?? "";
  return numericValue(normalized).missing ? null : normalized;
}

const SUBPLOT_HEIGHT = 250;
// What the subplots share when there are few of them: one or two still fill it.
const FILLED_HEIGHT = 540;
const CHART_MARGINS = 100;

/** Pixels for all subplots: a panel height of 1 is the default size. */
export function chartHeight(panels: readonly { height: number }[]): number {
  const unit = Math.max(SUBPLOT_HEIGHT, FILLED_HEIGHT / panels.length);
  const weight = panels.reduce((sum, panel) => sum + panel.height, 0);
  return panels.length
    ? unit * weight + CHART_MARGINS
    : FILLED_HEIGHT + CHART_MARGINS;
}
