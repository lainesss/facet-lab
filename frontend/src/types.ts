export type ColumnKind = "numeric" | "categorical";
export type SeriesMode = "line" | "scatter" | "line-scatter";
export type AxisSide = "left" | "right";
export type MarkerShape =
  "circle" | "rect" | "roundRect" | "triangle" | "diamond" | "pin" | "arrow";

export interface EntityFile {
  id: string;
  file: File;
}

export type DataRow = Record<string, string | null | undefined>;

export interface ColumnInfo {
  name: string;
  kind: ColumnKind;
  empty?: boolean;
}

export interface EntityData {
  entity: EntityFile;
  timeColumn: string;
  rows: DataRow[];
  columns: ColumnInfo[];
  /** Columns that were requested when the rows were read. */
  loaded: string[];
}

export interface SeriesSpec {
  id: string;
  column: string;
  label: string;
  mode: SeriesMode;
  axis: AxisSide;
  color: string;
  lineWidth?: number;
  markerSize?: number;
  markerShape?: MarkerShape;
}

export interface PanelSpec {
  id: string;
  title: string;
  height: number;
  series: SeriesSpec[];
}

export interface CategoryMarkerSpec {
  column: string;
  label: string;
  color: string;
  enabled: boolean;
}

export interface LayoutPreset {
  panels: PanelSpec[];
  categoryMarkers: CategoryMarkerSpec[];
}

export interface NamedPreset {
  id: string;
  name: string;
  /** Drawn for every entity that has no layout of its own. */
  layout: LayoutPreset;
  entities: Record<string, LayoutPreset>;
}

export interface CategoryEvent {
  column: string;
  label: string;
  timestamp: string;
  value: string;
  previousValue: string | null;
  color: string;
}
