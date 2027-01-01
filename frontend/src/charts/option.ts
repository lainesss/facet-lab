/** What ECharts is told to draw for a file under a layout. */
import type * as echarts from "echarts";
import { numericValue } from "../tabular-data";
import { attachCategoryMarkers } from "./category-markers";
import { seriesName, timeTooltip } from "./tooltip";
import { valueAxis, paddedMin, paddedMax } from "./axes";
import type { PlotArea } from "../notes/layer";
import type { EntityData, LayoutPreset, PanelSpec } from "../types";

/** The plot's margins; a right axis needs room only when some chart has one. */
export const LEFT = 78;
export const RIGHT = 28;
export const RIGHT_WITH_AXIS = 88;

/** Times of the values that have no neighbour to be connected to. */
function isolatedTimes(points: unknown[][]): Set<unknown> {
  return new Set(
    points
      .filter(
        (point, index) =>
          point[1] !== null &&
          (points[index - 1]?.[1] ?? null) === null &&
          (points[index + 1]?.[1] ?? null) === null,
      )
      .map((point) => point[0]),
  );
}

export function chartOption(
  data: EntityData,
  preset: LayoutPreset,
  chartHeight: number,
  interaction: "pan" | "zoom" | "draw",
): {
  option: echarts.EChartsOption;
  /** Where each panel is drawn, and the axis that shapes on it follow. */
  plots: Omit<PlotArea, "width">[];
  yAxisIds: string[];
} {
  const plots: Omit<PlotArea, "width">[] = [];
  const anyRightAxis = preset.panels.some((panel) =>
    panel.series.some((spec) => spec.axis === "right"),
  );
  const panelLayout = panelPositions(
    preset.panels,
    chartHeight,
    preset.categoryMarkers.some((marker) => marker.enabled) ? 76 : 48,
  );
  const grid: echarts.GridComponentOption[] = [];
  const titles: echarts.TitleComponentOption[] = [];
  const xAxis: echarts.XAXisComponentOption[] = [];
  const yAxis: echarts.YAXisComponentOption[] = [];
  const series: echarts.SeriesOption[] = [];

  for (const [index, panel] of preset.panels.entries()) {
    const layout = panelLayout[index];
    grid.push({
      left: LEFT,
      // Room for a right axis only when some chart has one.
      right: anyRightAxis ? RIGHT_WITH_AXIS : RIGHT,
      top: layout.top + 24,
      height: Math.max(layout.height - 48, 60),
      show: true,
      borderColor: "#dbe4ef",
      backgroundColor: "#f8fafc",
    });
    // An axis without signals has no scale to tie a shape to.
    if (panel.series.length)
      plots.push({
        panel: panel.id,
        axis: panel.series.some((spec) => spec.axis === "left")
          ? "left"
          : "right",
        x: LEFT,
        y: layout.top + 24,
        height: Math.max(layout.height - 48, 60),
      });
    titles.push({
      text: panel.title,
      left: LEFT,
      top: layout.top,
      textStyle: { color: "#1e293b", fontSize: 14, fontWeight: 600 },
    });
    xAxis.push({
      type: "time",
      gridIndex: index,
      min: paddedMin,
      max: paddedMax,
      axisLine: { lineStyle: { color: "#94a3b8" } },
      axisLabel: { color: "#64748b" },
      splitLine: { show: true, lineStyle: { color: "#e2e8f0" } },
    });
    const hasRightAxis = panel.series.some((spec) => spec.axis === "right");
    yAxis.push(
      valueAxis(index, "left", true),
      valueAxis(index, "right", hasRightAxis),
    );

    for (const spec of panel.series) {
      const numericData = data.rows.map((row) => [
        row[data.timeColumn],
        numberOrNull(row[spec.column]),
      ]);
      const size = spec.markerSize ?? 5;
      // A value between two gaps has no line segment, so it needs a marker.
      const alone = spec.mode === "line" ? isolatedTimes(numericData) : null;
      series.push({
        type: spec.mode === "scatter" ? "scatter" : "line",
        name: seriesName(spec),
        xAxisIndex: index,
        yAxisIndex: index * 2 + (spec.axis === "right" ? 1 : 0),
        data: numericData,
        showSymbol: spec.mode !== "line" || Boolean(alone?.size),
        symbol: spec.markerShape ?? "circle",
        symbolSize: alone?.size
          ? (value: unknown[]) => (alone.has(value[0]) ? size : 0)
          : size,
        connectNulls: false,
        lineStyle: { color: spec.color, width: spec.lineWidth ?? 1.5 },
        itemStyle: { color: spec.color },
        emphasis: { focus: "series" },
      } satisfies echarts.LineSeriesOption | echarts.ScatterSeriesOption);
    }
  }

  const categoryLegend = attachCategoryMarkers(series, data, preset);
  const option: echarts.EChartsOption = {
    animation: false,
    backgroundColor: "#ffffff",
    title: titles,
    grid,
    xAxis,
    yAxis,
    series,
    legend: [
      {
        type: "scroll",
        data: [
          ...new Set(
            preset.panels.flatMap((panel) => panel.series.map(seriesName)),
          ),
        ],
        top: 3,
        left: LEFT,
        right: 22,
        textStyle: { color: "#334155" },
      },
      ...(categoryLegend ? [categoryLegend] : []),
    ],
    // One time line through every chart lists all signals at that moment. A
    // cross would add the height of the cursor, which is no value of the data.
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    tooltip: {
      className: "chart-values",
      trigger: "axis",
      axisPointer: { type: "line" },
      formatter: timeTooltip(data, preset),
      confine: true,
    },
    dataZoom: [
      {
        type: "inside",
        // Lines keep running to the points outside the window.
        filterMode: "none",
        xAxisIndex: preset.panels.map((_, index) => index),
        moveOnMouseMove: interaction === "pan",
        zoomOnMouseWheel: true,
        moveOnMouseWheel: false,
      },
      {
        type: "slider",
        filterMode: "none",
        xAxisIndex: preset.panels.map((_, index) => index),
        bottom: 16,
        height: 38,
        handleSize: "110%",
        moveHandleSize: 9,
        borderColor: "#cbd5e1",
        backgroundColor: "#f1f5f9",
        fillerColor: "rgba(37, 99, 235, 0.12)",
        handleStyle: {
          color: "#fff",
          borderColor: "#94a3b8",
          borderWidth: 1,
        },
        moveHandleStyle: { color: "#94a3b8" },
        textStyle: { color: "#64748b", fontSize: 12 },
      },
    ],
  };
  return { option, plots, yAxisIds: yAxis.map((axis) => String(axis.id)) };
}

function panelPositions(
  panels: PanelSpec[],
  chartHeight: number,
  firstTop = 48,
): { top: number; height: number }[] {
  const available = Math.max(120, chartHeight - firstTop - 72);
  const totalWeight = panels.reduce((sum, panel) => sum + panel.height, 0);
  let offset = firstTop;
  return panels.map((panel) => {
    const height = (available * panel.height) / totalWeight;
    const position = { top: offset, height };
    offset += height;
    return position;
  });
}

function numberOrNull(value: string | null | undefined): number | null {
  return numericValue(value).value;
}
