/** The settings that travel with a data folder. Its content may come from anyone. */
import type {
  CategoryMarkerSpec,
  LayoutPreset,
  NamedPreset,
  PanelSpec,
  SeriesSpec,
} from "./types";

export type DatasetFileType = "csv" | "parquet";

export interface FolderConfig {
  name?: string;
  fileType?: DatasetFileType;
  timeColumn?: string;
  presets: NamedPreset[];
}

export function emptyConfig(): FolderConfig {
  return { presets: [] };
}

export function parseConfig(text: string): FolderConfig {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || !Array.isArray(value.presets))
    throw new Error("This settings file has an unknown format.");
  const config = emptyConfig();
  if (typeof value.name === "string") config.name = value.name;
  if (value.fileType === "csv" || value.fileType === "parquet")
    config.fileType = value.fileType;
  if (typeof value.timeColumn === "string")
    config.timeColumn = value.timeColumn;
  for (const preset of value.presets as unknown[]) {
    if (!isRecord(preset)) continue;
    const layout = parseLayout(preset.layout);
    if (layout && isId(preset.id) && typeof preset.name === "string")
      config.presets.push({
        id: preset.id,
        name: preset.name,
        layout,
        entities: parseLayouts(preset.entities),
      });
  }
  return config;
}

/** Layouts by file path without its extension. */
function parseLayouts(value: unknown): Record<string, LayoutPreset> {
  return Object.fromEntries(
    Object.entries(isRecord(value) ? value : {}).flatMap(([path, stored]) => {
      const layout = parseLayout(stored);
      return layout ? [[path, layout]] : [];
    }),
  );
}

/** Rebuild a layout from known fields only; the editor renders them as markup. */
export function parseLayout(value: unknown): LayoutPreset | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.panels) ||
    !Array.isArray(value.categoryMarkers)
  )
    return null;
  return {
    panels: value.panels.filter(isRecord).flatMap(parsePanel),
    categoryMarkers: value.categoryMarkers
      .filter(isRecord)
      .flatMap(parseMarker),
  };
}

function parsePanel(value: Record<string, unknown>): PanelSpec[] {
  if (!isId(value.id) || !Array.isArray(value.series)) return [];
  return [
    {
      id: value.id,
      title: textValue(value.title),
      height: number(value.height, 0.5, 4, 1),
      series: value.series.filter(isRecord).flatMap(parseSeries),
    },
  ];
}

function parseSeries(value: Record<string, unknown>): SeriesSpec[] {
  if (!isId(value.id) || typeof value.column !== "string") return [];
  const shapes = [
    "circle",
    "rect",
    "roundRect",
    "triangle",
    "diamond",
    "pin",
    "arrow",
  ] as const;
  return [
    {
      id: value.id,
      column: value.column,
      label: textValue(value.label),
      mode:
        value.mode === "scatter" || value.mode === "line-scatter"
          ? value.mode
          : "line",
      axis: value.axis === "right" ? "right" : "left",
      color: color(value.color),
      lineWidth: number(value.lineWidth, 0.5, 12, 1.5),
      markerSize: number(value.markerSize, 1, 30, 5),
      markerShape:
        shapes.find((shape) => shape === value.markerShape) ?? "circle",
    },
  ];
}

function parseMarker(value: Record<string, unknown>): CategoryMarkerSpec[] {
  if (typeof value.column !== "string") return [];
  return [
    {
      column: value.column,
      label: textValue(value.label),
      color: color(value.color),
      enabled: value.enabled === true,
    },
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value);
}
function textValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function number(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}
function color(value: unknown): string {
  return typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value)
    ? value
    : "#2563eb";
}
