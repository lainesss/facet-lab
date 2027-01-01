import type * as echarts from "echarts";
import type {
  CategoryEvent,
  CategoryMarkerSpec,
  EntityData,
  LayoutPreset,
} from "../types";
import { escapeHtml } from "../ui/html";
import { timeOf } from "../time";

/** Past this many changes, full lines would hide the signals behind them. */
const DENSE_CHANGES = 30;
const FAINTEST = 0.2;

const dashIcon = "path://M0,0H5V2H0Z M8,0H13V2H8Z M16,0H21V2H16Z";

/** Keep every feature's color, including features that change at the same time. */
export function attachCategoryMarkers(
  series: echarts.SeriesOption[],
  data: EntityData,
  layout: LayoutPreset,
): echarts.LegendComponentOption | null {
  const markers = layout.categoryMarkers.filter((marker) => marker.enabled);
  if (!markers.length) return null;
  const events = categoryEvents(data, markers);
  const groups = new Map<number, CategoryEvent[]>();
  for (const event of events) {
    const timestamp = timeOf(event.timestamp);
    const group = groups.get(timestamp) ?? [];
    group.push(event);
    groups.set(timestamp, group);
  }

  for (const [panel] of layout.panels.entries()) {
    for (const marker of markers) {
      const changes = events.filter((event) => event.column === marker.column);
      const dense = changes.length > DENSE_CHANGES;
      const opacity = dense
        ? Math.max(FAINTEST, DENSE_CHANGES / changes.length)
        : 1;
      const markLine: echarts.MarkLineComponentOption = {
        silent: false,
        symbol: ["none", "none"],
        label: { show: false },
        tooltip: { trigger: "item" },
        data: changes.map((event) => {
          const group = groups.get(timeOf(event.timestamp)) ?? [event];
          const index = group.indexOf(event);
          // Alternating colored segments share the exact timestamp rather than covering each other.
          const dash = 7,
            slot = 10;
          return {
            xAxis: timeOf(event.timestamp),
            name: markerName(marker),
            label: { show: false },
            lineStyle: {
              color: marker.color,
              width: dense ? 1 : 2,
              opacity,
              type: [dash, slot * group.length - dash],
              dashOffset: index ? -index * slot : 0,
            },
            emphasis: { lineStyle: { width: 3, opacity: 1 } },
            tooltip: { formatter: eventTooltip(group) },
          };
        }),
      };
      // Each feature has its own legend entry and annotations on every subplot.
      series.push({
        id: `category-events-${panel}-${marker.column}`,
        name: markerName(marker),
        type: "line",
        xAxisIndex: panel,
        yAxisIndex: panel * 2,
        data: [],
        showSymbol: false,
        lineStyle: { color: marker.color, type: "dashed" },
        itemStyle: { color: marker.color },
        markLine,
      } satisfies echarts.LineSeriesOption);
    }
  }

  return {
    type: "scroll",
    top: 28,
    left: 78,
    right: 22,
    itemWidth: 21,
    itemHeight: 3,
    textStyle: { color: "#475569", fontSize: 12 },
    tooltip: { show: true },
    data: markers.map((marker) => {
      const markerEvents = events.filter(
        (event) => event.column === marker.column,
      );
      const count = markerEvents.filter(
        (event) => event.previousValue !== null,
      ).length;
      const initial = markerEvents.find(
        (event) => event.previousValue === null,
      );
      const available = data.rows.some((row) =>
        Object.hasOwn(row, marker.column),
      );
      return {
        name: markerName(marker),
        icon: dashIcon,
        itemStyle: { color: marker.color },
        tooltip: {
          formatter: `${escapeHtml(marker.column)}<br>${initial ? `Initial: ${escapeHtml(initial.value)}<br>${count} changes` : available ? "No recorded values" : "Column unavailable"}`,
        },
      };
    }),
  };
}

function markerName(marker: CategoryMarkerSpec): string {
  const label = marker.label.trim() || marker.column;
  return `Category · ${label}${label === marker.column ? "" : ` (${marker.column})`}`;
}

function categoryEvents(
  data: EntityData,
  markers: CategoryMarkerSpec[],
): CategoryEvent[] {
  const events: CategoryEvent[] = [];
  for (const marker of markers) {
    let previous: string | null = null;
    for (const row of data.rows) {
      const current = row[marker.column];
      if (current === null || current === undefined || current === previous)
        continue;
      const timestamp = row[data.timeColumn];
      if (!timestamp || !Number.isFinite(timeOf(timestamp))) continue;
      events.push({
        column: marker.column,
        label: marker.label || marker.column,
        timestamp,
        value: current,
        previousValue: previous,
        color: marker.color,
      });
      previous = current;
    }
  }
  return events;
}

function eventTooltip(group: CategoryEvent[]): string {
  const heading = group.every((event) => event.previousValue === null)
    ? "Initial values"
    : "Category changes";
  return `<div style="max-width:360px;white-space:normal;overflow-wrap:anywhere"><div style="font-weight:600;margin-bottom:8px">${heading}</div><div style="color:#64748b;margin-bottom:10px">${escapeHtml(group[0].timestamp)}</div>${group.map((event) => `<div style="margin-top:8px"><span style="display:inline-block;width:10px;height:3px;margin:0 7px 3px 0;background:${/^#[0-9a-f]{6}$/i.test(event.color) ? event.color : "#64748b"}"></span><strong>${escapeHtml(event.label)}</strong>${event.label === event.column ? "" : `<span style="color:#64748b"> (${escapeHtml(event.column)})</span>`}<div style="margin-top:3px">${event.previousValue === null ? escapeHtml(event.value) : `${escapeHtml(event.previousValue)} → ${escapeHtml(event.value)}`}</div></div>`).join("")}</div>`;
}
