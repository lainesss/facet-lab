import * as echarts from "echarts";
import { BoxZoom } from "./charts/box-zoom";
import type { BoxSelection } from "./charts/box-zoom";
import { chartOption, LEFT, RIGHT, RIGHT_WITH_AXIS } from "./charts/option";
import { visibleExtent } from "./charts/window";
import { zoomedAxis, paddedExtent } from "./charts/axes";

import type { PlotArea, Surface } from "./notes/layer";
import type { EntityData, LayoutPreset } from "./types";

/** A file opens on its latest days; the slider stretches to the rest. */
const DAY = 24 * 60 * 60 * 1000;
const OPENING_WINDOW = 30 * DAY;
/** Fewer days with rows than this and the window would show mostly nothing. */
const OPENING_DAYS = 15;

export type Interaction = "pan" | "zoom" | "draw";

export class ExplorerChart implements Surface {
  private readonly chart: echarts.ECharts;

  private readonly element: HTMLElement;

  private readonly resizeObserver: ResizeObserver;

  private readonly boxZoom: BoxZoom;

  /** What an empty chart says; without a file there is nothing to say. */
  public emptyText = "";

  private panelCount = 0;

  /** Value axes whose range was drawn with a box. */
  private readonly boxedAxes = new Set<string>();

  private panelIds: string[] = [];

  /** Where each panel is drawn, and the axis that shapes on it follow. */
  private plots: Omit<PlotArea, "width">[] = [];

  private panelHasRightAxis: boolean[] = [];

  private baseOption: echarts.EChartsOption | null = null;
  private renderedFile: File | null = null;
  private renderedLayout = "";
  private interaction: Interaction = "pan";

  public constructor(element: HTMLElement) {
    this.element = element;
    this.chart = echarts.init(element, undefined, { renderer: "canvas" });
    for (const event of ["datazoom", "legendselectchanged"])
      this.chart.on(event, () => {
        this.fitValueAxes();
      });
    this.boxZoom = new BoxZoom(element, {
      gridAt: (x, y) =>
        this.interaction === "zoom" ? this.gridAt(x, y) : null,
      selected: (selection, end) => {
        this.applyBoxZoom(selection, end[0], end[1]);
      },
    });
    this.element.classList.add("is-pan-active");
    this.resizeObserver = new ResizeObserver(() => {
      this.chart.resize();
    });
    this.resizeObserver.observe(element);
    this.element.addEventListener("dblclick", this.resetOnDoubleClick);
  }

  /** `since` is a time the opening window must reach back to. */
  public render(
    data: EntityData,
    preset: LayoutPreset,
    since = Infinity,
  ): void {
    this.chart.resize();
    const layout = JSON.stringify(
      preset.panels.map((panel) => [
        panel.id,
        panel.series.map((spec) => [spec.id, spec.column, spec.axis]),
      ]),
    );
    // The time range belongs to the file once a signal has drawn it; value
    // ranges also need equal charts.
    const shown =
      this.renderedFile === data.entity.file && this.plots.length > 0
        ? this.chart.getOption()
        : null;
    const previous = this.renderedLayout === layout ? shown : null;
    this.renderedFile = data.entity.file;
    this.renderedLayout = layout;
    this.panelCount = preset.panels.length;
    this.panelIds = preset.panels.map((panel) => panel.id);
    this.panelHasRightAxis = preset.panels.map((panel) =>
      panel.series.some((spec) => spec.axis === "right"),
    );
    this.plots = [];
    if (!previous) this.boxedAxes.clear();
    if (preset.panels.length === 0) {
      const emptyOption: echarts.EChartsOption = {
        title: {
          text: this.emptyText,
          left: "center",
          top: "middle",
          textStyle: {
            color: "#64748b",
            fontWeight: "normal",
            fontFamily: "Inter, sans-serif",
          },
        },
      };
      this.chart.setOption(emptyOption, { notMerge: true });
      this.baseOption = this.chart.getOption() as echarts.EChartsOption;
      return;
    }

    const { option, plots, yAxisIds } = chartOption(
      data,
      preset,
      this.chart.getHeight() || 640,
      this.interaction,
    );
    this.plots = plots;
    this.chart.setOption(option, { notMerge: true });
    // getOption already returns a copy, including axis formatter functions.
    this.baseOption = this.chart.getOption() as echarts.EChartsOption;
    if (shown) {
      const zoom = shown.dataZoom as echarts.DataZoomComponentOption[];
      this.chart.setOption({
        dataZoom: zoom.map((item) => ({
          start: item.start,
          end: item.end,
          startValue: item.startValue,
          endValue: item.endValue,
        })),
      });
    } else this.showLatest(data, since);
    if (previous) {
      const axes = previous.yAxis as echarts.YAXisComponentOption[];
      const legends = previous.legend as echarts.LegendComponentOption[];
      this.chart.setOption({
        yAxis: axes.flatMap((axis, index) =>
          this.boxedAxes.has(yAxisIds[index])
            ? [{ id: yAxisIds[index], min: axis.min, max: axis.max }]
            : [],
        ),
        legend: legends.map((legend) => ({ selected: legend.selected })),
      });
    }
    this.fitValueAxes();
  }

  /** Zoom to the last days of a long file. Resetting shows all of it. */
  private showLatest(data: EntityData, since: number): void {
    const time = (row: number): number =>
      echarts.number.parseDate(data.rows[row]?.[data.timeColumn]).getTime();
    // Rows are ordered by time.
    const last = time(data.rows.length - 1);
    const from = Math.min(last - OPENING_WINDOW, since);
    if (!(from > time(0))) return;
    const days = new Set<number>();
    for (
      let row = data.rows.length - 1;
      row >= 0 &&
      days.size < OPENING_DAYS &&
      time(row) >= last - OPENING_WINDOW;
      row--
    )
      days.add(Math.floor(time(row) / DAY));
    if (days.size < OPENING_DAYS) return;
    this.chart.dispatchAction({
      type: "dataZoom",
      dataZoomIndex: 0,
      startValue: from,
      endValue: last,
    });
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.boxZoom.dispose();
    this.element.removeEventListener("dblclick", this.resetOnDoubleClick);
    this.chart.dispose();
  }

  public resetZoom(): void {
    this.boxZoom.cancel();
    this.boxedAxes.clear();
    if (this.baseOption !== null) {
      this.chart.setOption(this.baseOption, { notMerge: true });
      this.setInteraction(this.interaction);
    }
  }

  /** Call after every repaint: zoom, pan, resize or a changed legend. */
  public onRepaint(listener: () => void): void {
    this.chart.on("rendered", listener);
  }

  public areas(): PlotArea[] {
    const width =
      this.chart.getWidth() -
      LEFT -
      (this.panelHasRightAxis.includes(true) ? RIGHT_WITH_AXIS : RIGHT);
    return this.plots.map((plot) => ({ ...plot, width }));
  }

  public toPixel(
    area: PlotArea,
    point: [number, number],
  ): [number, number] | null {
    const pixel = this.chart.convertToPixel(this.finder(area), point);
    return pixel.every(Number.isFinite) ? [pixel[0], pixel[1]] : null;
  }

  public toData(
    area: PlotArea,
    pixel: [number, number],
  ): [number, number] | null {
    const index = this.plotIndex(area);
    return this.coordinateAt(index, pixel[0], pixel[1], area.axis);
  }

  private plotIndex(area: PlotArea): number {
    return this.panelIds.indexOf(area.panel);
  }

  private finder(area: PlotArea): { xAxisIndex: number; yAxisIndex: number } {
    const index = this.plotIndex(area);
    return {
      xAxisIndex: index,
      yAxisIndex: index * 2 + (area.axis === "right" ? 1 : 0),
    };
  }

  public setInteraction(mode: Interaction): void {
    this.interaction = mode;
    this.boxZoom.cancel();
    this.element.classList.toggle("is-box-zoom-active", mode === "zoom");
    this.element.classList.toggle("is-pan-active", mode === "pan");
    if (this.panelCount > 0)
      this.chart.setOption({
        dataZoom: [
          {
            moveOnMouseMove: mode === "pan",
            zoomOnMouseWheel: true,
            moveOnMouseWheel: false,
          },
        ],
      });
  }

  private readonly resetOnDoubleClick = (event: MouseEvent): void => {
    const rect = this.element.getBoundingClientRect();
    if (
      this.gridAt(event.clientX - rect.left, event.clientY - rect.top) !== null
    ) {
      this.resetZoom();
    }
  };

  private applyBoxZoom(
    selection: BoxSelection,
    endX: number,
    endY: number,
  ): void {
    const startLeft = this.coordinateAt(
      selection.gridIndex,
      selection.startX,
      selection.startY,
      "left",
    );
    const endLeft = this.coordinateAt(selection.gridIndex, endX, endY, "left");
    if (startLeft === null || endLeft === null) {
      return;
    }
    const [startValue, endValue] = paddedExtent(
      Math.min(startLeft[0], endLeft[0]),
      Math.max(startLeft[0], endLeft[0]),
    );
    this.chart.dispatchAction({
      type: "dataZoom",
      dataZoomIndex: 0,
      startValue,
      endValue,
    });

    const yAxis: echarts.YAXisComponentOption[] = [
      zoomedAxis(
        selection.gridIndex,
        "left",
        Math.min(startLeft[1], endLeft[1]),
        Math.max(startLeft[1], endLeft[1]),
      ),
    ];
    if (this.panelHasRightAxis[selection.gridIndex]) {
      const startRight = this.coordinateAt(
        selection.gridIndex,
        selection.startX,
        selection.startY,
        "right",
      );
      const endRight = this.coordinateAt(
        selection.gridIndex,
        endX,
        endY,
        "right",
      );
      if (startRight !== null && endRight !== null) {
        yAxis.push(
          zoomedAxis(
            selection.gridIndex,
            "right",
            Math.min(startRight[1], endRight[1]),
            Math.max(startRight[1], endRight[1]),
          ),
        );
      }
    }
    for (const axis of yAxis) this.boxedAxes.add(String(axis.id));
    this.chart.setOption({ yAxis });
  }

  /** Scale each value axis to what the time window shows. */
  private fitValueAxes(): void {
    if (!this.plots.length) return;
    const option = this.chart.getOption();
    const zoom = (
      option.dataZoom as { startValue: number; endValue: number }[]
    )[0];
    const ranges = new Map<number, [number, number]>();
    // A signal switched off in the legend must not stretch the axis.
    const selected = Object.assign(
      {},
      ...(option.legend as { selected?: Record<string, boolean> }[]).map(
        (legend) => legend.selected,
      ),
    ) as Record<string, boolean>;
    for (const series of option.series as {
      name: string;
      yAxisIndex?: number;
      data?: [string, number | null][];
    }[]) {
      if (!(selected[series.name] ?? true)) continue;
      const index = series.yAxisIndex ?? 0;
      const range = visibleExtent(
        (series.data ?? []).map(([time, value]) => [
          echarts.number.parseDate(time).getTime(),
          value,
        ]),
        zoom.startValue,
        zoom.endValue,
      );
      if (!range) continue;
      const known = ranges.get(index) ?? range;
      ranges.set(index, [
        Math.min(known[0], range[0]),
        Math.max(known[1], range[1]),
      ]);
    }
    this.chart.setOption({
      yAxis: [...ranges]
        .map(([index, [min, max]]) =>
          zoomedAxis(
            Math.floor(index / 2),
            index % 2 ? "right" : "left",
            min,
            max,
          ),
        )
        .filter((axis) => !this.boxedAxes.has(String(axis.id))),
    });
  }

  private coordinateAt(
    gridIndex: number,
    x: number,
    y: number,
    axis: "left" | "right",
  ): [number, number] | null {
    const coordinate = this.chart.convertFromPixel(
      {
        xAxisIndex: gridIndex,
        yAxisIndex: gridIndex * 2 + (axis === "right" ? 1 : 0),
      },
      [x, y],
    );
    if (!Array.isArray(coordinate) || coordinate.length < 2) {
      return null;
    }
    const values = coordinate.map(Number);
    return Number.isFinite(values[0]) && Number.isFinite(values[1])
      ? [values[0], values[1]]
      : null;
  }

  private gridAt(x: number, y: number): number | null {
    for (let gridIndex = 0; gridIndex < this.panelCount; gridIndex += 1) {
      if (this.chart.containPixel({ gridIndex }, [x, y])) {
        return gridIndex;
      }
    }
    return null;
  }
}
