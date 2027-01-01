/** The values of every signal at the moment under the pointer. */
import * as echarts from "echarts";
import { numericValue } from "../tabular-data";
import { escapeHtml } from "../ui/html";
import type { EntityData, LayoutPreset, SeriesSpec } from "../types";

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

/** What the legend and the values call a signal. */
export function seriesName(spec: SeriesSpec): string {
  return spec.label.trim() || spec.column;
}

/**
 * Read one row of the data rather than the points ECharts hands over: a sampled
 * line would give each chart its own, slightly different moment.
 */
export function timeTooltip(
  data: EntityData,
  preset: LayoutPreset,
): (params: unknown) => string {
  const signals = preset.panels.flatMap((panel) => panel.series);
  let times: number[] | null = null;
  return (params) => {
    const first: unknown = Array.isArray(params) ? params[0] : params;
    const pointed = Number((first as { axisValue?: unknown }).axisValue);
    times ??= data.rows.map((row) =>
      echarts.number.parseDate(row[data.timeColumn]).getTime(),
    );
    const index = nearest(times, pointed);
    // A file without rows is refused before it is drawn.
    const row = data.rows[index];
    const lines = signals.map((spec) => {
      const { value } = numericValue(row[spec.column]);
      const shown = value === null ? "no data" : format.format(value);
      return `<div class="tooltip-signal"><i style="background:${spec.color}"></i><span>${escapeHtml(seriesName(spec))}</span><b>${shown}</b></div>`;
    });
    const time = escapeHtml(row[data.timeColumn] ?? "");
    return `<div class="tooltip-time">${time}</div>${lines.join("")}`;
  };
}

/** The position of the closest of ascending times. */
function nearest(times: number[], wanted: number): number {
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] < wanted) low = middle + 1;
    else high = middle;
  }
  return low > 0 && wanted - times[low - 1] < times[low] - wanted
    ? low - 1
    : low;
}
