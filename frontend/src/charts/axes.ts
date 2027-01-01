import type * as echarts from "echarts";

export function valueAxis(
  gridIndex: number,
  side: "left" | "right",
  show: boolean,
): echarts.YAXisComponentOption {
  return {
    id: axisId(gridIndex, side),
    type: "value",
    gridIndex,
    position: side,
    show,
    // `scale` avoids forcing zero into every view; min/max retain a little
    // breathing room so a line or marker never touches the plot border.
    scale: true,
    min: paddedNumericMin,
    max: paddedNumericMax,
    axisLabel: { color: "#64748b", formatter: formatAxisNumber },
    axisLine: { show: true, lineStyle: { color: "#94a3b8" } },
    splitLine: { show: side === "left", lineStyle: { color: "#e2e8f0" } },
  };
}

export function zoomedAxis(
  gridIndex: number,
  side: "left" | "right",
  min: number,
  max: number,
): echarts.YAXisComponentOption {
  const [paddedMinValue, paddedMaxValue] = paddedNumericExtent(min, max);
  return {
    id: axisId(gridIndex, side),
    min: paddedMinValue,
    max: paddedMaxValue,
  };
}

export function paddedMin(extent: { min: number; max: number }): number {
  return paddedExtent(extent.min, extent.max)[0];
}

export function paddedMax(extent: { min: number; max: number }): number {
  return paddedExtent(extent.min, extent.max)[1];
}

export function paddedExtent(min: number, max: number): [number, number] {
  const span = max - min;
  // A constant signal has no span, so use its magnitude as the fallback.
  const reference = span > 0 ? span : Math.max(Math.abs(min), Math.abs(max), 1);
  const padding = reference * 0.05;
  return [min - padding, max + padding];
}

function paddedNumericMin(extent: { min: number; max: number }): number {
  return paddedNumericExtent(extent.min, extent.max)[0];
}

function paddedNumericMax(extent: { min: number; max: number }): number {
  return paddedNumericExtent(extent.min, extent.max)[1];
}

function paddedNumericExtent(min: number, max: number): [number, number] {
  const [rawMin, rawMax] = paddedExtent(min, max);
  const step = niceStep((rawMax - rawMin) / 8);
  return [roundDown(rawMin, step), roundUp(rawMax, step)];
}

function niceStep(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const factor =
    normalized <= 1
      ? 1
      : normalized <= 2
        ? 2
        : normalized <= 2.5
          ? 2.5
          : normalized <= 5
            ? 5
            : 10;
  return factor * magnitude;
}

function roundDown(value: number, step: number): number {
  return Number((Math.floor(value / step) * step).toPrecision(14));
}

function roundUp(value: number, step: number): number {
  return Number((Math.ceil(value / step) * step).toPrecision(14));
}

function formatAxisNumber(value: number | string): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return String(value);
  }
  if (
    numeric !== 0 &&
    (Math.abs(numeric) >= 1_000_000 || Math.abs(numeric) < 0.001)
  ) {
    return numeric.toExponential(2);
  }
  return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 }).format(
    numeric,
  );
}

function axisId(gridIndex: number, side: "left" | "right"): string {
  return `panel-${gridIndex}-${side}-axis`;
}
