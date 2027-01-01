import test from "node:test";
import assert from "node:assert/strict";
import * as echarts from "echarts";
import { loadSource } from "./load-source.mjs";
const { ExplorerChart } = await loadSource("chart");
const { newPanel, newSeries } = await loadSource("data");

const render = (rows, markers) => {
  const chart = Object.create(ExplorerChart.prototype);
  chart.chart = echarts.init(null, undefined, {
    renderer: "svg",
    ssr: true,
    width: 900,
    height: 640,
  });
  chart.interaction = "pan";
  chart.boxZoom = { cancel() {} };
  chart.boxedAxes = new Set();
  chart.emptyText = "";
  chart.element = { classList: { toggle() {} } };
  const data = {
    entity: { id: "well", file: new File([], "well.csv") },
    timeColumn: "ts",
    columns: [{ name: "x", kind: "numeric" }],
    rows,
  };
  const preset = {
    categoryMarkers: markers,
    panels: [0, 1].map((index) => ({
      ...newPanel(),
      title: `Chart ${index + 1}`,
      series: [newSeries("x", "#2563eb")],
    })),
  };
  chart.render(data, preset);
  chart.fixture = { data, preset };
  return chart;
};
const marker = (column, color = "#059669") => ({
  column,
  color,
  label: column,
  enabled: true,
});

test("simultaneous category changes retain all three colors on every subplot and have a separate legend", () => {
  const chart = render(
    [
      { ts: "2025-01-01", x: "1", motor: "A", pump: "P", equipment: "E" },
      { ts: "2025-01-02", x: "2", motor: "<B>", pump: "Q", equipment: "F" },
      { ts: "2025-01-03", x: "3", motor: "<B>", pump: "Q", equipment: "F" },
    ],
    [
      marker("motor", "#7c3aed"),
      marker("pump", "#059669"),
      marker("equipment", "#ea580c"),
    ],
  );
  try {
    const option = chart.chart.getOption(),
      annotations = option.series.filter((series) => series.markLine);
    assert.equal(annotations.length, 6);
    assert.deepEqual(
      annotations.map((series) => series.xAxisIndex),
      [0, 0, 0, 1, 1, 1],
    );
    for (const annotation of annotations) {
      assert.equal(annotation.markLine.label.show, false);
      assert.equal(annotation.markLine.data.length, 2);
      assert.equal(annotation.markLine.data[0].label.show, false);
      const initialTooltip = annotation.markLine.data[0].tooltip.formatter;
      assert.ok(initialTooltip.includes("Initial values"));
      assert.ok(!initialTooltip.includes("→"));
      const tooltip = annotation.markLine.data[1].tooltip.formatter;
      assert.ok(tooltip.includes("A → &lt;B&gt;"));
      assert.ok(tooltip.includes("P → Q"));
      assert.ok(tooltip.includes("E → F"));
      assert.equal(annotation.data.length, 0);
    }
    assert.deepEqual(
      option.legend[0].data.map((item) =>
        typeof item === "string" ? item : item.name,
      ),
      ["x"],
    );
    assert.deepEqual(
      option.legend[1].data.map((item) => [item.name, item.itemStyle.color]),
      [
        ["Category · motor", "#7c3aed"],
        ["Category · pump", "#059669"],
        ["Category · equipment", "#ea580c"],
      ],
    );
    for (const panel of [0, 1]) {
      const lines = annotations
        .filter((series) => series.xAxisIndex === panel)
        .map((series) => series.markLine.data[1]);
      assert.equal(
        new Set(lines.map((line) => line.xAxis)).size,
        1,
        "timestamps must not be shifted to separate the colors",
      );
      assert.deepEqual(
        lines.map((line) => line.lineStyle.color),
        ["#7c3aed", "#059669", "#ea580c"],
      );
      assert.deepEqual(
        lines.map((line) => line.lineStyle.dashOffset),
        [0, -10, -20],
      );
      assert.ok(lines.every((line) => line.lineStyle.type[1] === 23));
    }
    chart.chart.dispatchAction({ type: "legendUnSelect", name: "x" });
    assert.equal(
      chart.chart.getOption().series.filter((series) => series.markLine).length,
      6,
    );
    chart.chart.dispatchAction({
      type: "legendUnSelect",
      name: "Category · pump",
    });
    assert.equal(
      chart.chart.getOption().legend[1].selected["Category · pump"],
      false,
    );
    assert.notEqual(
      chart.chart.getOption().legend[1].selected["Category · motor"],
      false,
    );
  } finally {
    chart.chart.dispose();
  }
});

test("category events are retained beyond 40 changes and ignore absent columns", () => {
  const rows = Array.from({ length: 71 }, (_, i) => ({
    ts: new Date(Date.UTC(2025, 0, i + 1)).toISOString(),
    x: String(i),
    motor: String(i % 2),
  }));
  const chart = render(rows, [marker("motor"), marker("absent")]);
  try {
    const option = chart.chart.getOption();
    assert.equal(
      option.series.find((series) => series.markLine).markLine.data.length,
      71,
    );
    assert.ok(
      option.series
        .filter((series) => series.name === "Category · absent")
        .every((series) => !series.markLine.data.length),
    );
    assert.equal(
      option.legend[1].data.find((item) => item.name === "Category · absent")
        .tooltip.formatter,
      "absent<br>Column unavailable",
    );
  } finally {
    chart.chart.dispose();
  }
});

test("unchanged features stay in the category legend, disabled features do not, and hiding a feature persists across redraws", () => {
  const rows = [
    { ts: "2025-01-01", x: "1", motor: "A", pump: "P" },
    { ts: "2025-01-02", x: "2", motor: "B", pump: "P" },
  ];
  const chart = render(rows, [
    marker("motor"),
    marker("pump"),
    { ...marker("off"), enabled: false },
  ]);
  try {
    const before = chart.chart.getOption();
    assert.equal(before.legend[1].data.length, 2);
    assert.equal(
      before.legend[1].data.find((item) => item.name === "Category · pump")
        .tooltip.formatter,
      "pump<br>Initial: P<br>0 changes",
    );
    for (const series of before.series.filter(
      (series) => series.name === "Category · pump",
    )) {
      assert.equal(series.markLine.data.length, 1);
      // A date is local midnight, where the line draws that row.
      assert.equal(
        series.markLine.data[0].xAxis,
        Date.parse(`${rows[0].ts}T00:00`),
      );
      assert.ok(
        series.markLine.data[0].tooltip.formatter.includes("Initial values"),
      );
    }
    chart.chart.dispatchAction({
      type: "legendUnSelect",
      name: "Category · motor",
    });
    chart.render(chart.fixture.data, chart.fixture.preset);
    assert.equal(
      chart.chart.getOption().legend[1].selected["Category · motor"],
      false,
    );
  } finally {
    chart.chart.dispose();
  }
});

test("the first known category value is shown once even after missing values or invalid dates", () => {
  const rows = [
    { ts: "invalid", x: "1", motor: "A" },
    { ts: "2025-01-01", x: "2", motor: null },
    { ts: "2025-01-02", x: "3", motor: "A" },
    { ts: "2025-01-03", x: "4", motor: "A" },
  ];
  const chart = render(rows, [marker("motor")]);
  try {
    for (const series of chart.chart
      .getOption()
      .series.filter((series) => series.markLine)) {
      assert.equal(series.markLine.data.length, 1);
      assert.equal(
        series.markLine.data[0].xAxis,
        Date.parse("2025-01-02T00:00"),
      );
      assert.ok(
        series.markLine.data[0].tooltip.formatter.includes("Initial values"),
      );
    }
  } finally {
    chart.chart.dispose();
  }
});

test("pan is the default, box selection is explicit, and the larger slider has space below the axes", () => {
  const chart = render(
    [
      { ts: "2025-01-01", x: "1" },
      { ts: "2025-01-02", x: "2" },
    ],
    [],
  );
  try {
    assert.equal(chart.chart.getOption().dataZoom[0].moveOnMouseMove, true);
    chart.interaction = "pan";
    chart.setInteraction("zoom");
    assert.equal(chart.chart.getOption().dataZoom[0].moveOnMouseMove, false);
    chart.resetZoom();
    assert.equal(chart.chart.getOption().dataZoom[0].moveOnMouseMove, false);
    chart.setInteraction("pan");
    assert.equal(chart.chart.getOption().dataZoom[0].moveOnMouseMove, true);
    const option = chart.chart.getOption(),
      slider = option.dataZoom.find((zoom) => zoom.type === "slider");
    assert.equal(slider.height, 38);
    const last = option.grid.at(-1);
    assert.ok(
      last.top + last.height + 24 < 640 - slider.bottom - slider.height,
    );
  } finally {
    chart.chart.dispose();
  }
});

test("a line marks only the values that have gaps on both sides", () => {
  const values = ["1", null, "2", null, "3", "4"];
  const rows = values.map((x, index) => ({ ts: `2025-01-0${index + 1}`, x }));
  const chart = render(rows, []);
  const [series] = chart.chart.getOption().series;
  assert.equal(series.showSymbol, true);
  assert.deepEqual(
    rows.map((row) => series.symbolSize([row.ts, row.x])),
    [5, 0, 5, 0, 0, 0],
  );
  const whole = render(rows.slice(4), []);
  assert.equal(whole.chart.getOption().series[0].showSymbol, false);
  chart.chart.dispose();
  whole.chart.dispose();
});

test("the chart places shapes by data, and they follow a zoom", () => {
  const chart = render(
    ["01", "02", "03", "04"].map((day, index) => ({
      ts: `2025-01-${day}T00:00:00`,
      x: String(index),
    })),
    [],
  );
  try {
    // Without a page the chart cannot measure itself again.
    chart.chart.resize({ width: 900, height: 640 });
    const [area, second] = chart.areas();
    assert.equal(area.panel, chart.fixture.preset.panels[0].id);
    assert.equal(area.axis, "left");
    // No chart has a right axis, so no room is kept for one.
    assert.equal(area.width, 900 - 78 - 28);
    assert.ok(second.y > area.y);
    const point = [Date.parse("2025-01-02T00:00:00"), 1];
    const pixel = chart.toPixel(area, point);
    const [time, value] = chart.toData(area, pixel);
    assert.ok(Math.abs(time - point[0]) < 1000);
    assert.ok(Math.abs(value - point[1]) < 1e-6);
    chart.chart.dispatchAction({ type: "dataZoom", start: 0, end: 50 });
    assert.ok(chart.toPixel(area, point)[0] > pixel[0]);
  } finally {
    chart.chart.dispose();
  }
});

test("a long file opens on its last 30 days, reaching back to older shapes", () => {
  const day = 24 * 60 * 60 * 1000;
  const first = Date.parse("2024-01-01T00:00:00");
  const rows = Array.from({ length: 101 }, (_, index) => ({
    ts: new Date(first + index * day).toISOString(),
    x: String(index),
  }));
  const chart = render(rows, []);
  try {
    const { data, preset } = chart.fixture;
    const window = () => {
      const [zoom] = chart.chart.getOption().dataZoom;
      return [Math.round(zoom.start), Math.round(zoom.end)];
    };
    const [start, end] = window();
    assert.ok(start > 60 && start < 75, `starts at ${start}%`);
    assert.ok(end > 90);

    chart.chart.dispatchAction({ type: "dataZoom", start: 10, end: 50 });
    preset.panels[0].series.push(newSeries("x", "#059669"));
    chart.render(data, preset);
    assert.deepEqual(window(), [10, 50], "adding a signal keeps the range");

    chart.resetZoom();
    assert.deepEqual(window(), [0, 100]);

    // A new chart has no signal yet, so the range is chosen when one arrives.
    const added = { ...data, entity: { id: "c", file: new File([], "c.csv") } };
    const empty = { ...preset, panels: [{ ...newPanel(), series: [] }] };
    chart.render(added, empty);
    chart.render(added, preset);
    assert.ok(window()[0] > 60, "the first signal opens on the latest days");

    const other = { ...data, entity: { id: "b", file: new File([], "b.csv") } };
    chart.render(other, preset, first + 20 * day);
    assert.ok(window()[0] > 15 && window()[0] < 30, "reaches the shape");
  } finally {
    chart.chart.dispose();
  }
});

test("the pointer is one time line through all charts, without a cursor value", () => {
  const chart = render([{ ts: "2025-01-01", x: "1" }], []);
  try {
    const option = chart.chart.getOption();
    assert.equal(option.tooltip[0].axisPointer.type, "line");
    assert.deepEqual(option.axisPointer[0].link, [{ xAxisIndex: "all" }]);
  } finally {
    chart.chart.dispose();
  }
});

test("the tooltip lists every signal of one row, whatever point was hit", () => {
  const chart = render(
    [
      { ts: "2025-01-01T00:00:00", x: "1.23456" },
      { ts: "2025-01-02T00:00:00", x: null },
    ],
    [],
  );
  try {
    const [{ formatter }] = chart.chart.getOption().tooltip;
    const at = (time) => formatter([{ axisValue: Date.parse(time) }]);
    const first = at("2025-01-01T08:00:00");
    assert.ok(first.includes("2025-01-01T00:00:00"));
    assert.equal(first.match(/<b>1.235<\/b>/g).length, 2, "both charts");
    const second = at("2025-01-01T20:00:00");
    assert.equal(second.match(/<b>no data<\/b>/g).length, 2);
  } finally {
    chart.chart.dispose();
  }
});

test("frequent category changes turn faint, so the signals stay readable", () => {
  const rows = Array.from({ length: 61 }, (_, index) => ({
    ts: new Date(Date.UTC(2025, 0, 1, index)).toISOString(),
    x: "1",
    mode: String(index % 2),
    stage: index < 30 ? "a" : "b",
  }));
  const chart = render(rows, [marker("mode"), marker("stage")]);
  try {
    const [mode, stage] = chart.chart
      .getOption()
      .series.filter((series) => series.markLine)
      .map((series) => series.markLine.data[1].lineStyle);
    assert.equal(mode.width, 1);
    assert.equal(mode.opacity, 30 / 61);
    assert.equal(stage.width, 2);
    assert.equal(stage.opacity, 1);
  } finally {
    chart.chart.dispose();
  }
});

test("a signal switched off in the legend no longer stretches its axis", () => {
  const rows = [
    { ts: "2025-01-01", small: "1", big: "1000" },
    { ts: "2025-01-02", small: "2", big: "2000" },
  ];
  const chart = render(rows, []);
  try {
    const { data, preset } = chart.fixture;
    preset.panels = [
      {
        ...newPanel(),
        series: [newSeries("small"), newSeries("big", "#dc2626")],
      },
    ];
    chart.render(data, preset);
    for (const event of ["datazoom", "legendselectchanged"])
      chart.chart.on(event, () => chart.fitValueAxes());
    assert.ok(chart.chart.getOption().yAxis[0].max >= 2000);
    chart.chart.dispatchAction({ type: "legendToggleSelect", name: "big" });
    assert.ok(chart.chart.getOption().yAxis[0].max < 10);
  } finally {
    chart.chart.dispose();
  }
});
