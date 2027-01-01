import type { LayoutPreset } from "./types";

/** High-contrast categorical colors; they stay distinct on a white chart. */
export const DISCRETE_PALETTE = [
  "#2563eb",
  "#dc2626",
  "#059669",
  "#7c3aed",
  "#ea580c",
  "#0891b2",
  "#be123c",
  "#4d7c0f",
  "#a16207",
  "#4338ca",
] as const;

export function nextPaletteColor(preset: LayoutPreset): string {
  const used = new Set([
    ...preset.panels.flatMap((panel) =>
      panel.series.map((series) => series.color),
    ),
    ...preset.categoryMarkers.map((marker) => marker.color),
  ]);
  return (
    DISCRETE_PALETTE.find((color) => !used.has(color)) ??
    DISCRETE_PALETTE[used.size % DISCRETE_PALETTE.length]
  );
}
