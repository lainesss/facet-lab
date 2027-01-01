/** Shapes drawn on the charts, kept in a file that can be passed around. */
import { parseLayout } from "../config";
import type { AxisSide, LayoutPreset, PanelSpec } from "../types";

export const NOTES_FILE = "facet-lab.notes.json";

const KINDS = ["free", "line", "rect", "ellipse"] as const;
export type ShapeKind = (typeof KINDS)[number];

/** A time as written in the file and a value of the panel's axis. */
export type NotePoint = [time: string, value: number];

export interface Shape {
  id: string;
  panel: string;
  axis: AxisSide;
  kind: ShapeKind;
  points: NotePoint[];
  comment: string;
}

export interface EntityNotes {
  /** The charts the shapes were drawn on, so that a reader sees the same. */
  layout: LayoutPreset;
  shapes: Shape[];
}

/** Notes by file path without its extension. */
export type Notes = Map<string, EntityNotes>;

/** Read a notes file, which may come from anyone. */
export function parseNotes(text: string): Notes {
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || !isRecord(value.files))
    throw new Error("This notes file has an unknown format.");
  const notes: Notes = new Map();
  for (const [path, entry] of Object.entries(value.files)) {
    if (!isRecord(entry)) continue;
    const layout = parseLayout(entry.layout);
    const shapes = Array.isArray(entry.shapes)
      ? entry.shapes.flatMap(parseShape)
      : [];
    if (layout && shapes.length) notes.set(path, { layout, shapes });
  }
  return notes;
}

export function serializeNotes(notes: Notes): string {
  const files = Object.fromEntries(notes);
  return `${JSON.stringify({ files }, null, 2)}\n`;
}

/** Replace the shapes of a file, keeping every chart that still has one. */
export function setShapes(
  notes: Notes,
  path: string,
  layout: LayoutPreset,
  shapes: Shape[],
): void {
  if (!shapes.length) {
    notes.delete(path);
    return;
  }
  const current = new Set(layout.panels.map((panel) => panel.id));
  const used = new Set(shapes.map((shape) => shape.panel));
  const kept = (notes.get(path)?.layout.panels ?? []).filter(
    (panel) => used.has(panel.id) && !current.has(panel.id),
  );
  notes.set(path, {
    layout: structuredClone({
      ...layout,
      panels: [...layout.panels, ...kept],
    }),
    shapes,
  });
}

/** Whether a layout draws every chart that the notes were made on. */
export function showsNotes(
  layout: LayoutPreset | null,
  notes: EntityNotes,
): boolean {
  const signals = (panel: PanelSpec): string =>
    JSON.stringify(panel.series.map((spec) => [spec.column, spec.axis]));
  return notes.shapes.every((shape) => {
    const drawnOn = notes.layout.panels.find(({ id }) => id === shape.panel);
    const shown = layout?.panels.find(({ id }) => id === shape.panel);
    return !drawnOn || (!!shown && signals(shown) === signals(drawnOn));
  });
}

/** The first moment any shape covers, or infinity without shapes. */
export function earliestTime(shapes: Shape[]): number {
  return shapes
    .flatMap((shape) => shape.points)
    .reduce((first, [time]) => Math.min(first, Date.parse(time)), Infinity);
}

/** Whether a time in the data names its time zone, or is a plain epoch. */
export function isZoned(time: string | null | undefined): boolean {
  return /^\d+$|(Z|[+-]\d\d:?\d\d)$/i.test(time?.trim() ?? "");
}

/**
 * Write a chart time the way the data writes it. A time without a zone is read
 * as local, so it must be stored without one to land on the same row elsewhere.
 */
export function toStamp(time: number, zoned: boolean): string {
  const date = new Date(time);
  if (zoned) return date.toISOString();
  const local = new Date(time - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, -1);
}

function parseShape(value: unknown): Shape[] {
  if (!isRecord(value) || !Array.isArray(value.points)) return [];
  const kind = KINDS.find((item) => item === value.kind);
  const points = value.points.filter(isPoint);
  if (!kind || points.length < 2 || !isId(value.id) || !isId(value.panel))
    return [];
  return [
    {
      id: value.id,
      panel: value.panel,
      axis: value.axis === "right" ? "right" : "left",
      kind,
      points,
      comment: typeof value.comment === "string" ? value.comment : "",
    },
  ];
}

function isPoint(value: unknown): value is NotePoint {
  return (
    Array.isArray(value) &&
    typeof value[0] === "string" &&
    Number.isFinite(Date.parse(value[0])) &&
    Number.isFinite(value[1])
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value);
}
